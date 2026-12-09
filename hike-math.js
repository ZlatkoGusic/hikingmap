// ViaPeak — Pure math & catalog barrel module (ESM + globalThis.HikeMath)
import {
  ROUTE_PROFILES,
  SEARCH_QUICK_CATS,
  CAR_AUTO_ZOOM_PAUSE_MS,
  CAR_SNAP_IN_M,
  CAR_SNAP_OUT_M,
  CAR_BEARING_LOCK_SPEED_MPS,
  WEATHER_MODELS,
  ALPTOPO_DEM_SOURCE,
  ALPTOPO_VEC_SOURCE,
  APP_THEMES
} from './js/math/constants.js';

import {
  normAngle180,
  normAngle360,
  shortestAngleDelta,
  lerpAngleDeg,
  t3dClamp,
  haversineApproxM,
  destinationPoint,
  latLngToTilePx,
  decodeTerrariumElev,
  calcScaleBar,
  decodePolyline6,
  buildGeodeticCircleRing,
  buildRadiusGeoJson
} from './js/math/geo.js';

import {
  formatSosText,
  computeCompassCalibrationOffset,
  applyCompassHeading,
  calcDeviceOrientationHeading,
  calcSunPosition,
  calcMoonPosition,
  calcPolarisPosition,
  getSkyCalibrationOptions,
  shouldRestartGpsWatch,
  getTrailReturnPointer
} from './js/math/compass.js';

import {
  buildProtractorSpec,
  calcHeadingRayGeometry
} from './js/math/protractor.js';

import {
  aggregateWeatherHour,
  stepGloveWeatherNav
} from './js/math/weather.js';

import {
  formatWeatherPlaceName,
  formatWeatherSearchResults
} from './js/math/weather-search.js';

import {
  resolveQuickCatToggle,
  getCategorySearchPlan,
  resolveSearchRefPoint,
  buildSearchDedupKey,
  parseCoordinateQuery,
  parseSafeSearchCoord,
  parseGeoJsonLonLat,
  isEditDistanceOne,
  shouldRunComboAnchorSearch
} from './js/math/search-parse.js';

import {
  scoreSearchResult,
  rankAndDedupeSearchResults,
  parseTravelPlace,
  shouldPollTravelPlace,
  evaluateTravelPlaceChange
} from './js/math/search-rank.js';

import {
  getRouteProfile,
  calcRouteEtaMs,
  fmtDurationShort,
  calcRecElapsedMs,
  buildDirectSegment,
  resolveRouteOrigin,
  shouldOfferRouteAlternatives,
  buildRouteGpxXml,
  buildValhallaRequest,
  extractRouteCorridorLabel,
  rankRouteAlternatives,
  insertRouteWaypoint
} from './js/math/route-core.js';

import {
  computeElevationProfile,
  findBestRouteSnap,
  calcRouteSlopePct,
  findNearestPointIdx,
  sliceRemainingRoute,
  shouldTriggerReroute,
  pickRerouteTarget,
  spliceRerouteTail,
  slopeColorForPct,
  buildSlopeColoredSegments
} from './js/math/route-geometry.js';

import {
  snapRoundaboutAngle,
  calcRoundaboutExitAngle,
  buildRoundaboutIconSpec
} from './js/math/roundabout.js';

import {
  normalizeTurnLanes,
  parseBrouterTurns,
  parseOsrmTurns,
  parseValhallaTurns
} from './js/math/turns-parse.js';

import {
  extractFallbackTurns,
  mergeSegmentTurns,
  fmtTurnDist,
  getNextTurn,
  selectActiveLaneGuidance,
  resolveNavTurns,
  getNavSoundPattern,
  buildNavDestinationTexts
} from './js/math/turns-nav.js';

import {
  computeInitialCarNavHeading,
  resolveCarNavViewModeConfig,
  computeCarNavPadding,
  snapCarToRoute
} from './js/math/car-snap.js';

import {
  createCarNavInterpolator,
  pushCarNavGpsTarget,
  setCarNavInterpolatorTargets,
  stepCarNavInterpolator,
  calcCarSpeedZoomTarget,
  stepCarAutoZoom
} from './js/math/car-motion.js';

import { decodeMvtMountainPeaks } from './js/math/mvt-peaks.js';

import {
  decodeMvtVectorTile,
  extractAlpTopoDetailGeoJson
} from './js/math/mvt-decoder.js';

import {
  formatSegmentDistanceLabel,
  buildRoadSegmentDistanceLabels
} from './js/math/road-labels.js';

import {
  WORLD_OFFLINE_CONTINENTS,
  WORLD_OFFLINE_CATALOG,
  ALPTOPO_OFFLINE_PRESETS,
  WORLD_COUNTRY_REGIONS,
  detectCountryAtPoint,
  getCountryRegions,
  findAlpTopoItem,
  searchAlpTopoCatalog
} from './js/math/offline-catalog.js';

import {
  estimateTileCount,
  enumerateBboxTiles,
  enumerateBboxTilesWithHalo,
  planCountryOfflineDownload,
  planAlpTopoCountryDownload,
  computeTopoRegionTileKeys,
  computeDeletableTopoTileKeys,
  computeFrameSelectionBounds
} from './js/math/offline-tiles.js';

import {
  makeCanonicalTileCacheKey,
  parseCanonicalTileCacheKey,
  isValidCachedTilePayload,
  makeRenderedTileCacheKey,
  resolveTileLoadStrategy,
  createCancellableFetchPool,
  extractFontAssetUrlsFromCss,
  createAdaptiveDownloadController,
  formatEtaShort,
  calcDownloadRateAndEta
} from './js/math/offline-cache.js';

import {
  BALKAN_MOUNTAINS,
  BALKAN_PEAKS
} from './js/math/horizon-catalog.js';

import {
  calcHorizonElevationAngle,
  calcHorizonSamplingSpec,
  shadeHorizonTerrainPixel,
  extractHorizonRidgeChains,
  computeHorizonProfile,
  sampleHorizonRidgeAngle,
  checkHorizonVisibility
} from './js/math/horizon-profile.js';

import {
  calcHorizonZoomFov,
  stepHorizonZoom,
  projectHorizonTargets
} from './js/math/horizon-targets.js';

import {
  calcHorizonPitchRange,
  calcHorizonViewReachM,
  layoutHorizonLabels,
  formatHorizonTargetDetails,
  buildHorizonVisibleList
} from './js/math/horizon-layout.js';

import {
  alpTopoHypsometricRgb,
  computeAlpTopoReliefRgba,
  sampleDemBicubic,
  sampleDemBSpline
} from './js/math/alptopo-relief.js';

import {
  extractDemContours,
  getAlpTopoZoomStyle,
  getAlpTopoContourStyle
} from './js/math/alptopo-contours.js';

import {
  classifyAlpTopoPoi,
  classifyAlpTopoRoad,
  pickVisibleLineLabelAnchor,
  resolveViewportVectorSlots
} from './js/math/alptopo-classify.js';

import {
  computeLakeCenterLabel,
  dedupeViewportFeatures,
  filterAlpTopoPeaksByScale,
  filterAlpTopoPlacesByScale,
  computeFixedLakeAnchor
} from './js/math/alptopo-labels.js';

const api = (function () {
  'use strict';

  /**
   * Returns a human-readable Bosnian label for the currently active map tool,
   * or null when no tool / pick mode / calibration is active.
   */
  function getActiveToolLabel(state) {
    if (!state) return null;
    if (state.objPick || state.calOn) return 'Kalibracija';
    if (state.markMode) return 'Dodaj marker';
    if (state.pickCb) return 'Odabir tačke';
    const map = {
      bearing: 'Azimut',
      measure: 'Mjerenje',
      elev: 'Visina',
      radius: 'Radius',
      route: 'Planiraj rutu'
    };
    return (state.mode && map[state.mode]) || null;
  }

  /**
   * Resolves what pressing MENU should do given current menu visibility and submenu depth.
   * When on a submenu (e.g. OK quick menu), MENU returns to the Main Menu instead of closing.
   */
  function resolveMenuButtonAction(isMenuOpen, stackDepth) {
    if (!isMenuOpen) return 'open_main';
    if (Number(stackDepth) > 0) return 'return_main';
    return 'close';
  }

  /**
   * Resolves what pressing BACK should do inside an open menu.
   * From the OK quick menu (top-level 'cross' stack), BACK closes the menu directly
   * back to the map instead of falling into the Main Menu.
   */
  function resolveMenuBackAction(stack) {
    if (!Array.isArray(stack) || stack.length === 0) return 'close';
    if (stack.length === 1 && stack[0] && stack[0].id === 'cross') return 'close';
    return 'pop';
  }

  /**
   * Resolves pointer/touch release on the one-handed slide menu.
   */
  function resolveMenuSlideRelease(opts) {
    const dx = Number(opts && opts.dx) || 0;
    const dy = Number(opts && opts.dy) || 0;
    const hoveredIdx = opts && typeof opts.hoveredIdx === 'number' ? opts.hoveredIdx : -1;
    const scrollable = Boolean(opts && opts.scrollable);
    const moved = Boolean(opts && opts.moved);

    if (dx > 64 && Math.abs(dx) > Math.abs(dy) * 1.35) {
      return { action: 'close' };
    }
    if (hoveredIdx >= 0 && (!scrollable || !moved)) {
      return { action: 'select', idx: hoveredIdx };
    }
    return { action: 'none' };
  }

  /**
   * Determines whether the app should keep Screen Wake Lock active.
   * Always holds Wake Lock while visible if keepAwake is enabled, OR whenever
   * recording, live navigation, or A->B route tracking is active.
   */
  function shouldHoldWakeLock(state) {
    if (!state || !state.isVisible) return false;
    return Boolean(state.keepAwake || state.isRecording || state.isNavigating || state.isRouting || state.isDownloading);
  }

  /**
   * Pure 3-zone D-pad navigation state machine for Glove Mode search:
   * vertical order = 'kbd' (typing place, top priority) -> 'cats' (quick categories below) -> 'sr' (results list).
   */
  function stepGloveSearchNav(state, key, opts) {
    const catCount = Math.max(1, Number(opts && opts.catCount) || 6);
    const catCols = Math.max(1, Number(opts && opts.catCols) || 3);
    const kbdRows = Math.max(1, Number(opts && opts.kbdRows) || 6);
    const kbdCols = Math.max(1, Number(opts && opts.kbdCols) || 8);
    const srCount = Math.max(0, Number(opts && opts.srCount) || 0);

    let zone = (state && state.zone) || 'kbd';
    let prevZone = (state && state.prevZone) === 'cats' ? 'cats' : 'kbd';
    let catIdx = Math.max(0, Math.min(catCount - 1, Number(state && state.catIdx) || 0));
    let kr = Math.max(0, Math.min(kbdRows - 1, Number(state && state.kr) || 0));
    let kc = Math.max(0, Math.min(kbdCols - 1, Number(state && state.kc) || 0));
    let srIdx = srCount > 0 ? Math.max(0, Math.min(srCount - 1, Number(state && state.srIdx) || 0)) : 0;

    if (key === 'back') {
      if (zone === 'sr') {
        return { action: 'move', zone: prevZone, prevZone, catIdx, kr, kc, srIdx: 0 };
      }
      return { action: 'close', zone, prevZone, catIdx, kr, kc, srIdx };
    }

    if (zone === 'kbd') {
      if (key === 'left') {
        kc = (kc + kbdCols - 1) % kbdCols;
      } else if (key === 'right') {
        kc = (kc + 1) % kbdCols;
      } else if (key === 'down') {
        if (kr < kbdRows - 1) {
          kr += 1;
        } else {
          zone = 'cats';
          catIdx = Math.min(catCount - 1, Math.floor((kc * catCols) / kbdCols));
        }
      } else if (key === 'up') {
        if (kr > 0) {
          kr -= 1;
        } else if (srCount > 0) {
          prevZone = 'kbd';
          zone = 'sr';
          srIdx = 0;
        } else {
          const lastRowStart = Math.floor((catCount - 1) / catCols) * catCols;
          const col = Math.min(catCols - 1, Math.floor((kc * catCols) / kbdCols));
          zone = 'cats';
          catIdx = Math.min(catCount - 1, lastRowStart + col);
        }
      }
      return { action: 'move', zone, prevZone, catIdx, kr, kc, srIdx };
    }

    if (zone === 'cats') {
      if (key === 'left') {
        catIdx = (catIdx - 1 + catCount) % catCount;
      } else if (key === 'right') {
        catIdx = (catIdx + 1) % catCount;
      } else if (key === 'up') {
        if (catIdx - catCols >= 0) {
          catIdx -= catCols;
        } else {
          zone = 'kbd';
          kr = kbdRows - 1;
          kc = Math.min(kbdCols - 1, Math.floor(((catIdx % catCols) * kbdCols) / catCols));
        }
      } else if (key === 'down') {
        if (catIdx + catCols < catCount) {
          catIdx += catCols;
        } else if (srCount > 0) {
          prevZone = 'cats';
          zone = 'sr';
          srIdx = 0;
        } else {
          zone = 'kbd';
          kr = 0;
          kc = Math.min(kbdCols - 1, Math.floor(((catIdx % catCols) * kbdCols) / catCols));
        }
      }
      return { action: 'move', zone, prevZone, catIdx, kr, kc, srIdx };
    }

    // zone === 'sr'
    if (srCount === 0) {
      return { action: 'move', zone: prevZone, prevZone, catIdx, kr, kc, srIdx: 0 };
    }
    if (key === 'up') {
      if (srIdx <= 0) {
        zone = prevZone;
        srIdx = 0;
      } else {
        srIdx -= 1;
      }
    } else if (key === 'down') {
      if (srIdx >= srCount - 1) {
        zone = prevZone;
        srIdx = 0;
      } else {
        srIdx += 1;
      }
    }
    return { action: 'move', zone, prevZone, catIdx, kr, kc, srIdx };
  }

  /**
   * Determines whether the bottom `#gStatus` strip (`RUTA ...`) should be hidden
   * during active route navigation (`car`, `trail`, `foot`) so it does not duplicate
   * the top `#nav` card. Keeps the strip visible for transient alerts (SOS/compass),
   * active map tools, track recording, crosshair snaps, or direct marker nav.
   */
  function shouldHideCarNavStatusStrip(opts) {
    if (!opts || !opts.navActive) return false;
    const pf = opts.navProfile;
    if (pf !== 'car' && pf !== 'trail' && pf !== 'foot') return false;
    if (opts.hasTransientToast || opts.hasActiveTool || opts.isRecording || opts.hasSnap) return false;
    return true;
  }

  /**
   * Decides whether Auto-OLED battery saver should engage after inactivity.
   * Active during hiking/walking route navigation or unpaused track recording;
   * disabled in Car profile, when overlays are open, off-trail, or approaching a turn.
   */
  function shouldAutoOled(state) {
    if (!state || state.enabled === false) return false;
    if (!state.isVisible || state.oledOn || state.overlayOpen) return false;
    const activeRec = Boolean(state.isRecording && !state.isRecPaused);
    const activeFootNav = Boolean(state.isRouteNav && state.profile !== 'car');
    if (!activeRec && !activeFootNav) return false;
    if (state.isOffTrail) return false;
    if (state.turnUrgency === 'approach' || state.turnUrgency === 'imminent') return false;
    const timeoutMs = Number(state.timeoutMs) > 0 ? Number(state.timeoutMs) : 45000;
    return Number(state.idleMs) >= timeoutMs;
  }

  /**
   * Decides whether an active OLED screen should automatically wake back to the map
   * when approaching a junction or drifting off-trail (firing at most once per turn/event).
   */
  function shouldWakeOledForNav(state) {
    if (!state || !state.oledOn) return { wake: false, reason: null };
    if (state.isOffTrail && !state.lastWokeOffTrail) {
      return { wake: true, reason: 'off-trail' };
    }
    if (
      (state.turnUrgency === 'approach' || state.turnUrgency === 'imminent') &&
      Number.isInteger(state.turnIdx) &&
      state.turnIdx >= 0 &&
      state.turnIdx !== state.lastWokeTurnIdx
    ) {
      return { wake: true, reason: 'turn' };
    }
    return { wake: false, reason: null };
  }

  /**
   * Decides whether hiding/locking the screen should immediately emit a warning
   * tone + vibration + alert card because GPS recording or navigation will pause.
   */
  function shouldWarnOnBackground(state) {
    if (!state || !state.isHidden) return false;
    const activeRec = Boolean(state.isRecording && !state.isRecPaused);
    return activeRec || Boolean(state.isNavigating);
  }

  /**
   * Resolves the contextual icon and accessible label for the Touch Mode
   * action button (#tOkBtn). Glove Mode keeps its physical "OK" label.
   *
   * @param {object} [opts]
   * @returns {{ kind: 'pin'|'plus'|'check', label: string }}
   */
  function getTouchOkButtonState(opts) {
    const o = opts || {};
    if (o.isMenuOpen || o.isSheetOpen || o.isSearchOpen || o.isCalOn || o.isObjPick) {
      return { kind: 'check', label: 'Potvrdi' };
    }
    if (o.snapped) {
      return { kind: 'check', label: 'Otvori ili potvrdi označeno' };
    }
    if (o.hasPickCb) {
      if (o.isMarkMode) return { kind: 'plus', label: 'Postavi marker ovdje' };
      return { kind: 'check', label: 'Potvrdi odabranu tačku' };
    }
    if (o.mode === 'route') return { kind: 'plus', label: 'Dodaj tačku rute' };
    if (o.mode === 'measure') return { kind: 'plus', label: 'Dodaj tačku mjerenja' };
    if (o.mode === 'radius') return { kind: 'plus', label: 'Postavi tačku kruga' };
    if (o.mode === 'bearing') return { kind: 'check', label: 'Izmjeri azimut do tačke' };
    if (o.mode === 'elev') return { kind: 'check', label: 'Prikaži visinu tačke' };
    return { kind: 'pin', label: 'Akcije za tačku pod krstićem' };
  }

  /**
   * Resolves the state of the single Red Back / Exit button (#tBackBtn)
   * in Touch Mode across menus, sheets, search, map tools, and calibration.
   *
   * @param {object} [opts]
   * @returns {{ kind: 'hidden'|'back', label: string }}
   */
  function getTouchActionButtonState(opts) {
    const o = opts || {};
    if (o.isOffOpen) return { kind: 'back', label: 'Zatvori offline mape' };
    if (o.isHorizOpen) return { kind: 'back', label: 'Zatvori horizont' };
    if (o.isMenuOpen) return { kind: 'back', label: o.menuCanPop ? 'Nazad u prethodni meni' : 'Zatvori meni' };
    if (o.isSheetOpen) return { kind: 'back', label: 'Zatvori prozor' };
    if (o.isSearchOpen) return { kind: 'back', label: 'Zatvori pretragu' };
    if (o.isObjPick) return { kind: 'back', label: 'Odustani od objekta' };
    if (o.isCalOn) return { kind: 'back', label: 'Zatvori kalibraciju' };
    if (o.hasInfo) return { kind: 'back', label: 'Zatvori informacije' };
    if (o.hasTool) return { kind: 'back', label: 'Izađi iz alata' };
    if (o.hasNav) return { kind: 'back', label: 'Prekini navigaciju' };
    if (o.hasDrawings) return { kind: 'back', label: 'Ukloni crtež ili trag' };
    return { kind: 'hidden', label: '' };
  }

  /**
   * Resolves the contextual state of the Touch Mode Ruler / Confirm button
   * (#tOkBtn): acts as a Ruler menu toggle on idle map, menus, sheets, search,
   * and route dock; switches to Confirm (✓ / +) ONLY while actively aiming a
   * map tool, calibration, or snapped target under the crosshair.
   *
   * @param {object} [opts]
   * @returns {{ kind: 'ruler'|'plus'|'check', action: 'menu'|'confirm', label: string }}
   */
  function getTouchToolButtonState(opts) {
    const o = opts || {};
    if (o.isMenuOpen || o.isSheetOpen || o.isSearchOpen || o.isDockOpen || o.isOffOpen || o.isHorizOpen) {
      return { kind: 'ruler', action: 'menu', label: 'Alati za tačku pod krstićem' };
    }
    if (o.isObjPick) return { kind: 'check', action: 'confirm', label: 'Potvrdi objekat pod krstićem' };
    if (o.isCalOn) return { kind: 'check', action: 'confirm', label: 'Potvrdi kalibraciju i izađi' };
    if (o.snapped) return { kind: 'check', action: 'confirm', label: 'Otvori ili potvrdi označeno' };
    if (o.hasPickCb) {
      if (o.isMarkMode) return { kind: 'plus', action: 'confirm', label: 'Postavi marker pod krstićem' };
      return { kind: 'check', action: 'confirm', label: 'Potvrdi tačku pod krstićem' };
    }
    if (o.mode === 'route') return { kind: 'plus', action: 'confirm', label: 'Dodaj tačku rute pod krstićem' };
    if (o.mode === 'measure') return { kind: 'plus', action: 'confirm', label: 'Dodaj tačku mjerenja pod krstićem' };
    if (o.mode === 'radius') return { kind: 'plus', action: 'confirm', label: 'Postavi tačku kruga pod krstićem' };
    if (o.mode === 'bearing') return { kind: 'check', action: 'confirm', label: 'Izmjeri azimut do krstića' };
    if (o.mode === 'elev') return { kind: 'check', action: 'confirm', label: 'Prikaži visinu pod krstićem' };
    return { kind: 'ruler', action: 'menu', label: 'Alati za tačku pod krstićem' };
  }

  /**
   * Maps the screen-center crosshair (width/2, height/2) back into unrotated
   * map container coordinates when the map pane is rotated around
   * (width/2, height * rotOrigY) by mapAngRad radians.
   */
  function calcRotatedCrossPoint(width, height, rotOrigY, mapAngRad) {
    const w = Number(width) || 0;
    const h = Number(height) || 0;
    const oy = Number.isFinite(rotOrigY) ? rotOrigY : 0.5;
    const ang = Number.isFinite(mapAngRad) ? mapAngRad : 0;
    const px = w / 2;
    const py = h * oy;
    const dys = (0.5 - oy) * h;
    return {
      x: px + dys * Math.sin(ang),
      y: py + dys * Math.cos(ang)
    };
  }

  /**
   * Returns an immutable coordinate copy preferring the point frozen when a
   * menu opened over the live crosshair coordinate (prevents compass rotation
   * or GPS drift while a menu covers the screen from shifting the chosen spot).
   */
  function resolveFrozenMenuPoint(frozenPt, livePt) {
    const src = (frozenPt && Number.isFinite(frozenPt.lat) && Number.isFinite(frozenPt.lng))
      ? frozenPt
      : livePt;
    if (!src || !Number.isFinite(src.lat) || !Number.isFinite(src.lng)) return null;
    return { lat: src.lat, lng: src.lng };
  }

  /**
   * Computes the exact axis-aligned unrotated container pixel bounds that enclose all 4 corners
   * of a viewport rotated by `mapAngRad` around pivot `(viewW / 2, viewH * rotOrigY)`.
   * Eliminates diagonal tile-clipping cuts when `rotOrigY !== 0.5` (e.g. heading-up 0.68 pivot).
   */
  function computeRotatedViewportPixelBounds(viewW, viewH, rotOrigY, mapAngRad, marginPx) {
    const W = Math.max(1, Number(viewW) || 1);
    const H = Math.max(1, Number(viewH) || 1);
    const origY = Number.isFinite(Number(rotOrigY)) ? Math.max(0, Math.min(1, Number(rotOrigY))) : 0.5;
    const ang = Number.isFinite(Number(mapAngRad)) ? Number(mapAngRad) : 0;
    const m = Number.isFinite(Number(marginPx)) ? Math.max(0, Number(marginPx)) : 64;

    const px = W * 0.5;
    const py = H * origY;
    const ca = Math.cos(-ang);
    const sa = Math.sin(-ang);

    const corners = [
      [-m, -m],
      [W + m, -m],
      [-m, H + m],
      [W + m, H + m]
    ];

    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < 4; i++) {
      const dx = corners[i][0] - px;
      const dy = corners[i][1] - py;
      const ux = px + dx * ca - dy * sa;
      const uy = py + dx * sa + dy * ca;
      if (ux < minX) minX = ux;
      if (ux > maxX) maxX = ux;
      if (uy < minY) minY = uy;
      if (uy > maxY) maxY = uy;
    }

    const fMinX = Math.floor(minX);
    const cMaxX = Math.ceil(maxX);
    const fMinY = Math.floor(minY);
    const cMaxY = Math.ceil(maxY);
    return {
      minX: fMinX,
      maxX: cMaxX,
      minY: fMinY,
      maxY: cMaxY,
      width: Math.max(1, cMaxX - fMinX),
      height: Math.max(1, cMaxY - fMinY),
      minDx: fMinX - W * 0.5,
      maxDx: cMaxX - W * 0.5,
      minDy: fMinY - H * 0.5,
      maxDy: cMaxY - H * 0.5
    };
  }

  function resolveAppTheme(id) {
    const key = String(id || '').trim().toLowerCase();
    return APP_THEMES.find(t => t.id === key) || APP_THEMES[0];
  }

  function nextAppTheme(id) {
    const cur = resolveAppTheme(id);
    const idx = APP_THEMES.findIndex(t => t.id === cur.id);
    return APP_THEMES[(idx + 1) % APP_THEMES.length];
  }

  /**
   * Pure predicate verifying that the app is strictly in free browsing mode
   * (no active navigation, recording, tools, calibration, or overlays) before
   * allowing gesture-triggered 3D terrain relief mode.
   */
  function isTerrain3dFreeMode(st) {
    if (!st || typeof st !== 'object') return false;
    if (st.navActive || st.recActive) return false;
    if (st.mode || st.pickCb || st.markMode || st.objPick) return false;
    if (st.calOn || st.radOn || st.wxOn) return false;
    if (st.menuOpen || st.searchOpen || st.sheetOpen || st.dockOpen) return false;
    if (st.horizOpen || st.offOpen || st.oledOn) return false;
    return true;
  }

  /**
   * Classifies a two-finger touch movement as either a parallel vertical 'tilt'
   * gesture (for entering/adjusting 3D pitch), a 'pinch' (zoom/twist), or
   * 'undecided' (below threshold) so normal 2D pinch-zoom never triggers 3D.
   */
  function classifyTwoFingerGesture(p0a, p0b, p1a, p1b) {
    if (!p0a || !p0b || !p1a || !p1b) {
      return { kind: 'undecided', avgDy: 0, avgDx: 0, distRatio: 1, dAngDeg: 0 };
    }
    const d0 = Math.hypot(p0b.x - p0a.x, p0b.y - p0a.y);
    const d1 = Math.hypot(p1b.x - p1a.x, p1b.y - p1a.y);
    const distRatio = d0 > 4 ? (d1 / d0) : 1;
    const dy0 = p1a.y - p0a.y;
    const dy1 = p1b.y - p0b.y;
    const dx0 = p1a.x - p0a.x;
    const dx1 = p1b.x - p0b.x;
    const avgDy = (dy0 + dy1) * 0.5;
    const avgDx = (dx0 + dx1) * 0.5;
    const a0 = Math.atan2(p0b.y - p0a.y, p0b.x - p0a.x);
    const a1 = Math.atan2(p1b.y - p1a.y, p1b.x - p1a.x);
    const dAngDeg = normAngle180(((a1 - a0) * 180) / Math.PI);

    const sameVertDir = (dy0 * dy1) > 0;
    const absDy = Math.abs(avgDy);
    const absDx = Math.abs(avgDx);
    const distDelta = Math.abs(distRatio - 1);
    const distPxDelta = Math.abs(d1 - d0);

    // Parallel vertical two-finger drag -> tilt into 3D (forgiving of slight natural finger drift on mobile)
    if (sameVertDir && absDy >= 10 && absDy >= absDx * 0.95 && distDelta <= 0.22 && distPxDelta <= 28 && Math.abs(dAngDeg) <= 22) {
      return { kind: 'tilt', avgDy, avgDx, distRatio, dAngDeg };
    }
    // Deliberate pinch zoom or horizontal two-finger twist -> let Leaflet pinch/zoom handle it
    if ((distDelta >= 0.16 && distPxDelta >= 16) || (Math.abs(dAngDeg) >= 20 && absDy < 14) || (absDx >= 22 && absDx > absDy * 1.5)) {
      return { kind: 'pinch', avgDy, avgDx, distRatio, dAngDeg };
    }
    return { kind: 'undecided', avgDy, avgDx, distRatio, dAngDeg };
  }


  /**
   * Computes natural vertical relief exaggeration for 3D terrain by zoom level:
   * stronger alpine presence at regional zooms, closer to 1:1 on close hiking trails.
   */
  function calcTerrain3dExag(zoom) {
    const z = Number.isFinite(zoom) ? zoom : 13;
    const t = t3dClamp((z - 10.5) / 5.5, 0, 1);
    return +(1.58 - t * 0.40).toFixed(3);
  }

  /**
   * Builds gimbal-free column-major WebGL view, projection, and viewProj 4x4 matrices
   * in local ENU meters (+X East, +Y Up, +Z South) with exact 2D Leaflet ground scale
   * continuity at pitch = 0 deg.
   */
  function calcTerrain3dCameraMatrices(cam, viewport) {
    const lat = Number.isFinite(cam && cam.lat) ? cam.lat : 43.85;
    const zoom = t3dClamp(Number.isFinite(cam && cam.zoom) ? cam.zoom : 13, 8.5, 18);
    const pitchDeg = t3dClamp(Number.isFinite(cam && cam.pitchDeg) ? cam.pitchDeg : 45, 0, 72);
    const bearingDeg = normAngle360(Number.isFinite(cam && cam.bearingDeg) ? cam.bearingDeg : 0);
    const tx = Number.isFinite(cam && cam.targetX) ? cam.targetX : 0;
    const ty = Number.isFinite(cam && cam.targetY) ? cam.targetY : 0;
    const tz = Number.isFinite(cam && cam.targetZ) ? cam.targetZ : 0;

    const width = Math.max(1, Number(viewport && viewport.width) || 390);
    const height = Math.max(1, Number(viewport && viewport.height) || 844);
    const fovDeg = t3dClamp(Number(viewport && viewport.fovDeg) || 46, 28, 70);
    const fovRad = (fovDeg * Math.PI) / 180;
    const aspect = width / height;

    const cosLat = Math.max(0.15, Math.cos((lat * Math.PI) / 180));
    const mpp = (156543.03392 * cosLat) / Math.pow(2, zoom);
    const camDist = (height * 0.5 * mpp) / Math.tan(fovRad * 0.5);

    const pRad = (pitchDeg * Math.PI) / 180;
    const bRad = (bearingDeg * Math.PI) / 180;
    const sinP = Math.sin(pRad), cosP = Math.cos(pRad);
    const sinB = Math.sin(bRad), cosB = Math.cos(bRad);

    // Camera eye sits behind target along -bearing and elevated by cos(pitch)
    const eyeX = tx - sinB * camDist * sinP;
    const eyeY = ty + camDist * cosP;
    const eyeZ = tz + cosB * camDist * sinP;

    // Analytical orthonormal camera basis (zero gimbal lock even at pitch = 0)
    // Camera looks along forward = (sinB*sinP, -cosP, -cosB*sinP)
    // zAxis points from target -> eye = -forward
    const zx = -sinB * sinP, zy = cosP, zz = cosB * sinP;
    // Screen-up in world space = (sinB*cosP, sinP, -cosB*cosP)
    const ux = sinB * cosP, uy = sinP, uz = -cosB * cosP;
    // Screen-right = cross(up, zAxis) = (cosB, 0, sinB)
    const rx = cosB, ry = 0, rz = sinB;

    // Column-major view matrix
    const view = new Float32Array([
      rx, ux, zx, 0,
      ry, uy, zy, 0,
      rz, uz, zz, 0,
      -(rx * eyeX + ry * eyeY + rz * eyeZ),
      -(ux * eyeX + uy * eyeY + uz * eyeZ),
      -(zx * eyeX + zy * eyeY + zz * eyeZ),
      1
    ]);

    const near = Math.max(12, camDist * 0.015);
    const far = Math.max(32000, camDist * 30);
    const f = 1 / Math.tan(fovRad * 0.5);
    const nf = 1 / (near - far);

    const proj = new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0
    ]);

    // Column-major matrix multiply: viewProj = proj * view
    const viewProj = new Float32Array(16);
    for (let col = 0; col < 4; col++) {
      const c = col * 4;
      const v0 = view[c], v1 = view[c + 1], v2 = view[c + 2], v3 = view[c + 3];
      viewProj[c]     = proj[0] * v0 + proj[4] * v1 + proj[8]  * v2 + proj[12] * v3;
      viewProj[c + 1] = proj[1] * v0 + proj[5] * v1 + proj[9]  * v2 + proj[13] * v3;
      viewProj[c + 2] = proj[2] * v0 + proj[6] * v1 + proj[10] * v2 + proj[14] * v3;
      viewProj[c + 3] = proj[3] * v0 + proj[7] * v1 + proj[11] * v2 + proj[15] * v3;
    }

    return {
      view, proj, viewProj,
      eye: { x: eyeX, y: eyeY, z: eyeZ },
      target: { x: tx, y: ty, z: tz },
      right: { x: rx, y: ry, z: rz },
      up: { x: ux, y: uy, z: uz },
      forward: { x: -zx, y: -zy, z: -zz },
      camDist, mpp, near, far, pitchDeg, bearingDeg, zoom
    };
  }

  /**
   * Projects a local ENU 3D world point (wx East, wy Up, wz South) through viewProj
   * into CSS screen coordinates.
   */
  function projectWorldTo3dScreen(wx, wy, wz, viewProj, width, height) {
    if (!viewProj || viewProj.length < 16) return { x: 0, y: 0, ndcZ: 2, depth: -1, visible: false };
    const cx = viewProj[0] * wx + viewProj[4] * wy + viewProj[8]  * wz + viewProj[12];
    const cy = viewProj[1] * wx + viewProj[5] * wy + viewProj[9]  * wz + viewProj[13];
    const cz = viewProj[2] * wx + viewProj[6] * wy + viewProj[10] * wz + viewProj[14];
    const cw = viewProj[3] * wx + viewProj[7] * wy + viewProj[11] * wz + viewProj[15];
    if (cw <= 1e-4) return { x: 0, y: 0, ndcZ: 2, depth: cw, visible: false };
    const ndcX = cx / cw;
    const ndcY = cy / cw;
    const ndcZ = cz / cw;
    const x = (ndcX * 0.5 + 0.5) * width;
    const y = (0.5 - ndcY * 0.5) * height;
    const visible = ndcZ >= -1 && ndcZ <= 1 && ndcX >= -1.15 && ndcX <= 1.15 && ndcY >= -1.15 && ndcY <= 1.15;
    return { x, y, ndcZ, depth: cw, visible };
  }

  /**
   * Applies pitch, bearing, zoom, and bearing-aware ground pan deltas to a 3D camera
   * state and signals clean exit back to 2D Leaflet when tilted flat (< 4.5 deg) on release.
   */
  function stepTerrain3dCamera(cam, delta) {
    const lat0 = t3dClamp(Number.isFinite(cam && cam.lat) ? cam.lat : 43.85, -82, 82);
    const lon0 = Number.isFinite(cam && cam.lon) ? cam.lon : 18.41;
    const zoom0 = t3dClamp(Number.isFinite(cam && cam.zoom) ? cam.zoom : 13, 9.2, 17.2);
    const pitch0 = t3dClamp(Number.isFinite(cam && cam.pitchDeg) ? cam.pitchDeg : 0, 0, 68);
    const bearing0 = normAngle360(Number.isFinite(cam && cam.bearingDeg) ? cam.bearingDeg : 0);

    const dPitch = Number(delta && delta.dPitchDeg) || 0;
    const dBearing = Number(delta && delta.dBearingDeg) || 0;
    const dZoom = Number(delta && delta.dZoom) || 0;
    const panPxX = Number(delta && delta.panPxX) || 0;
    const panPxY = Number(delta && delta.panPxY) || 0;
    const released = !!(delta && delta.released);

    let pitchDeg = t3dClamp(pitch0 + dPitch, 0, 68);
    const bearingDeg = normAngle360(bearing0 + dBearing);
    const zoom = t3dClamp(zoom0 + dZoom, 9.2, 17.2);

    let lat = lat0;
    let lon = lon0;
    if (panPxX !== 0 || panPxY !== 0) {
      const cosLat = Math.max(0.15, Math.cos((lat0 * Math.PI) / 180));
      const mpp = (156543.03392 * cosLat) / Math.pow(2, zoom);
      // Scale vertical drag gently with pitch foreshortening so terrain feels glued to finger/mouse
      const pitchScale = 1 / Math.max(0.38, Math.cos((pitchDeg * Math.PI) / 180));
      const dRightM = -panPxX * mpp * 1.08;
      const dFwdM = panPxY * mpp * Math.min(2.2, pitchScale * 0.92);
      const bRad = (bearingDeg * Math.PI) / 180;
      const dEastM = dRightM * Math.cos(bRad) + dFwdM * Math.sin(bRad);
      const dNorthM = -dRightM * Math.sin(bRad) + dFwdM * Math.cos(bRad);
      lat = t3dClamp(lat0 + dNorthM / 111320, -82, 82);
      lon = lon0 + dEastM / (111320 * cosLat);
      if (lon > 180) lon -= 360;
      if (lon < -180) lon += 360;
    }

    const shouldExitTo2d = released && pitchDeg < 4.5;
    if (shouldExitTo2d) pitchDeg = 0;

    return { lat, lon, zoom, pitchDeg, bearingDeg, shouldExitTo2d };
  }

  /**
   * Computes a concentric dual-ring LOD plan for the 3D WebGL terrain engine:
   * - Inner detail ring renders at exact 1:1 2D zoom (innerTileZ = round(camZoom), up to z=15)
   *   with bounded tile count (<= 5x5) into a crisp 2048px GPU texture (1024px SW).
   * - Outer horizon ring covers the full terrain patch cleanly with <= 5x5 tiles so distant
   *   mountain ranges stretch smoothly into atmospheric fog without dropping foreground detail.
   */
  function calcTerrain3dLodPlan(camZoom, latDeg, halfSpanM, isSoftwareGl) {
    const z = t3dClamp(Number.isFinite(camZoom) ? camZoom : 13, 9.2, 17.2);
    const lat = t3dClamp(Number.isFinite(latDeg) ? latDeg : 43.85, -82, 82);
    const half = Math.max(1200, Number.isFinite(halfSpanM) ? halfSpanM : 6000);
    const cosLat = Math.max(0.15, Math.cos((lat * Math.PI) / 180));

    // Exact 1:1 foreground zoom matching 2D map (up to z=16 on desktop GPU for tack-sharp 100m trails)
    const maxInnerZ = isSoftwareGl ? 15 : 16;
    const innerTileZ = Math.max(10, Math.min(maxInnerZ, Math.round(z + 0.15)));
    const innerTileSpanM = (156543.03392 * cosLat / Math.pow(2, innerTileZ)) * 256;

    // Cover ~2.90 tiles across (strictly <= 4x4 = 16 tiles!) so 2048px GPU innerTex is
    // razor-sharp supersampled (ZERO blur!) while loading ~45% faster than a 5x5 grid.
    const idealInnerHalfM = Math.round(innerTileSpanM * 1.45);
    const innerHalfM = Math.max(
      Math.min(half * 0.90, Math.round(innerTileSpanM * 1.22)),
      Math.min(half * 0.78, idealInnerHalfM)
    );
    const innerScale = half / Math.max(1, innerHalfM);

    // Outer horizon ring: keep crisp 2048px texture on PC GPU (4x pixel density vs old 1024px!)
    // so mid-ground slopes outside the inner ring never turn blurry.
    const desiredOuterTileSpanM = (2 * half) / 3.8;
    let outerTileZ = Math.round(Math.log2((156543.03392 * cosLat * 256) / Math.max(1, desiredOuterTileSpanM)));
    outerTileZ = Math.max(9, Math.min(innerTileZ, outerTileZ));
    if (innerScale >= 1.45 && outerTileZ >= innerTileZ && innerTileZ > 9) {
      outerTileZ = innerTileZ - 1;
    }

    // Terrarium DEM mesh zoom (z=12 for close/mid mountain detail, tapering down at wide regional zooms)
    const demZ = Math.max(9, Math.min(12, innerTileZ - 1));

    const innerTexSize = isSoftwareGl ? 1024 : 2048;
    const outerTexSize = isSoftwareGl ? 512 : 2048;
    const innerDpr = isSoftwareGl ? 1.5 : 2;
    const outerDpr = isSoftwareGl ? 1 : 1.5;

    return {
      innerHalfM,
      innerScale,
      innerTileZ,
      outerTileZ,
      innerTexSize,
      outerTexSize,
      innerDpr,
      outerDpr,
      demZ
    };
  }

  /**
   * Returns isolated per-layer rendering parameters for 3D terrain draping so layers
   * never mix styles or double-shade baked hillshade maps (Alpska Topo / OpenTopoMap).
   */
  function getTerrain3dLayerStyle(layIdx) {
    switch (Number(layIdx)) {
      case 4:
        return { id: 'alptopo', baseHex: '#f3efdc', reliefStrength: 0.32, bakedHillshade: true, useVector: true };
      case 1:
        return { id: 'vektor', baseHex: '#eef1e9', reliefStrength: 0.82, bakedHillshade: false, useVector: true };
      case 0:
        return { id: 'topo', baseHex: '#e6ece3', reliefStrength: 0.35, bakedHillshade: true, useVector: false };
      case 2:
        return { id: 'street', baseHex: '#ebeef0', reliefStrength: 0.80, bakedHillshade: false, useVector: false };
      case 3:
        return { id: 'satelit', baseHex: '#2f3c31', reliefStrength: 0.95, bakedHillshade: false, useVector: false };
      default:
        return { id: 'alptopo', baseHex: '#f3efdc', reliefStrength: 0.32, bakedHillshade: true, useVector: true };
    }
  }

  // ==================== GPU MAPLIBRE STYLE SPEC (skripta_v6.py + existing zoom tiers) ====================
  const ALPTOPO_QGIS_PALETTE = Object.freeze({
    ground: '#f3efdc',
    paper: '#f6f1e4',
    demLow: '#dfe8d0',
    demMid: '#f0e6c8',
    demHigh: '#f7f4e6',
    forest: '#b8cf94',
    forestOpacity: 0.38,
    hsDark: '#96834e',
    hsMid: '#c2b07c',
    hsOpacity: 0.68,
    contourMinor: '#b59b63',
    contourIndex: '#876d38',
    contourLabel: '#7a602e',
    lakeFill: '#92c8eb',
    lakeOutline: '#3f84ba',
    wetlandWater: '#add6ef',
    wetlandOutline: '#67a3cc',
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
    trackCasing: '#4a3c2c',
    trackFill: '#f4efe1',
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

  const ALPTOPO_GLYPHS_REMOTE_URL = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
  const ALPTOPO_GLYPH_FONTS = Object.freeze([
    'Noto Sans Regular',
    'Noto Sans Bold',
    'Noto Sans Italic'
  ]);
  const ALPTOPO_GLYPH_RANGES = Object.freeze([
    '0-255',
    '256-511'
  ]);

  function enumerateAlpTopoGlyphUrls(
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
   * Builds the complete WebGL/GPU MapLibre GL JS style specification for ViaPeak,
   * embedding the Alpska Topo cartography palette, existing zoom-tier
   * visibility thresholds (Z_ML = Z_L - 1), upright Noto Sans labels, raster base layers,
   * clean offline vector base layer, Waymarked hiking trails overlay, and interactive
   * GeoJSON vector overlay layers (routes, tracks, ruler, markers).
   */
  function getTerrain3dSkySpec(themeId) {
    if (themeId === 'night') {
      return {
        'sky-color': '#101d2e',
        'horizon-color': '#233247',
        'fog-color': '#1b2636',
        'sky-horizon-blend': 0.6,
        'horizon-fog-blend': 0.7,
        'fog-ground-blend': 0.75
      };
    }
    return {
      'sky-color': '#8fc3ee',
      'horizon-color': '#eaf2f8',
      'fog-color': '#e9efe9',
      'sky-horizon-blend': 0.55,
      'horizon-fog-blend': 0.65,
      'fog-ground-blend': 0.68
    };
  }

  function buildAlpTopoMapLibreStyle(opts = {}) {
    const P = ALPTOPO_QGIS_PALETTE;
    const vecTilesUrl = opts.vecTilesUrl || 'alptopo-vec://{z}/{x}/{y}';
    const demTilesUrl = opts.demTilesUrl || 'alptopo-dem://{z}/{x}/{y}';
    const terrainDemTilesUrl = opts.terrainDemTilesUrl || demTilesUrl;
    const contourTilesUrl = opts.contourTilesUrl || 'alptopo-contour://{z}/{x}/{y}';
    const glyphsUrl = opts.glyphsUrl || 'alptopo-glyph://{fontstack}/{range}.pbf';
    const activeBase = opts.activeBase || 'topo';
    const trailsOn = !!opts.trailsOn;

    const vis = (baseId) => (activeBase === baseId ? 'visible' : 'none');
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

    const atVis = vis('alptopo');
    const vecVis = vis('vec');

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

    const sources = {
      openmaptiles: {
        type: 'vector',
        tiles: [vecTilesUrl],
        minzoom: 0,
        maxzoom: ALPTOPO_VEC_SOURCE.maxzoom,
        attribution: '© OpenFreeMap · © OpenStreetMap'
      },
      // Mid-zoom detail GeoJSON feeds populated from cached Z13/Z14 MVT tiles so hiking trails appear
      // continuously from Z10 (including 3D horizon LOD) and all Z14 POIs appear from Z12 (~1 km), handing off cleanly to openmaptiles.
      'alptopo-detail-trails': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      },
      'alptopo-detail-roads': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      },
      'alptopo-detail-pois': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      },
      // Dynamic worldwide junction-to-junction road & trail segment distance labels (red m/km text along paths/tracks)
      'alptopo-seg-distances': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      },
      'terrarium-dem': {
        type: 'raster-dem',
        tiles: [demTilesUrl],
        tileSize: ALPTOPO_DEM_SOURCE.tileSize,
        encoding: ALPTOPO_DEM_SOURCE.encoding,
        minzoom: ALPTOPO_DEM_SOURCE.minzoom,
        maxzoom: ALPTOPO_DEM_SOURCE.maxzoom,
        attribution: '© Mapzen Terrain'
      },
      // Dedicated raster-dem source for 3D map.setTerrain() sharing the exact same Terrarium URL/offline cache
      // so hillshade ('terrarium-dem') and 3D terrain ('terrain-dem') never contend on the same WebGL DEM texture.
      'terrain-dem': {
        type: 'raster-dem',
        tiles: [terrainDemTilesUrl],
        tileSize: ALPTOPO_DEM_SOURCE.tileSize,
        encoding: ALPTOPO_DEM_SOURCE.encoding,
        minzoom: ALPTOPO_DEM_SOURCE.minzoom,
        maxzoom: ALPTOPO_DEM_SOURCE.maxzoom,
        attribution: '© Mapzen Terrain'
      },
      contours: {
        type: 'vector',
        tiles: [contourTilesUrl],
        minzoom: 10,
        maxzoom: 15
      },
      'base-topo': {
        type: 'raster',
        tiles: ['hike-raster://topo/{z}/{x}/{y}'],
        tileSize: 256,
        maxzoom: 17,
        attribution: '© OpenStreetMap, SRTM | © OpenTopoMap'
      },
      'base-street': {
        type: 'raster',
        tiles: ['hike-raster://street/{z}/{x}/{y}'],
        tileSize: 256,
        maxzoom: 19,
        attribution: '© OpenStreetMap'
      },
      'base-sat': {
        type: 'raster',
        tiles: ['hike-raster://sat/{z}/{x}/{y}'],
        tileSize: 256,
        maxzoom: 19,
        attribution: 'Tiles © Esri'
      },
      'overlay-trails': {
        type: 'raster',
        tiles: ['hike-raster://trails/{z}/{x}/{y}'],
        tileSize: 256,
        maxzoom: 18,
        attribution: '© Waymarked Trails'
      },
      'hike-overlays': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      },
      'hike-radius': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      }
    };

    const layers = [
      // ==================== 0. BACKGROUND ====================
      {
        id: 'app-bg',
        type: 'background',
        paint: { 'background-color': P.ground }
      },

      // ==================== 1. RASTER BASE LAYERS (Topo, Street, Satelit) ====================
      {
        id: 'base-topo-layer',
        type: 'raster',
        source: 'base-topo',
        layout: { visibility: vis('topo') },
        paint: { 'raster-fade-duration': 0 }
      },
      {
        id: 'base-street-layer',
        type: 'raster',
        source: 'base-street',
        layout: { visibility: vis('street') },
        paint: { 'raster-fade-duration': 0 }
      },
      {
        id: 'base-sat-layer',
        type: 'raster',
        source: 'base-sat',
        layout: { visibility: vis('sat') },
        paint: { 'raster-fade-duration': 0 }
      },

      // ==================== 2. CLEAN VECTOR BASE LAYER (Vektor Offline) ====================
      {
        id: 'vec-bg',
        type: 'background',
        layout: { visibility: vecVis },
        paint: { 'background-color': '#eef1e9' }
      },
      {
        id: 'vec-landcover-wood',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        filter: ['==', ['get', 'class'], 'wood'],
        layout: { visibility: vecVis },
        paint: { 'fill-color': '#cbe2bc', 'fill-opacity': 0.85 }
      },
      {
        id: 'vec-landcover-grass',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        filter: ['in', ['get', 'class'], ['literal', ['grass', 'farmland']]],
        layout: { visibility: vecVis },
        paint: { 'fill-color': '#dcebc8', 'fill-opacity': 0.65 }
      },
      {
        id: 'vec-landuse-res',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landuse',
        filter: ['in', ['get', 'class'], ['literal', ['residential', 'suburb', 'neighbourhood']]],
        layout: { visibility: vecVis },
        paint: { 'fill-color': '#e2e0d7', 'fill-opacity': 0.7 }
      },
      {
        id: 'vec-water',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'water',
        layout: { visibility: vecVis },
        paint: { 'fill-color': '#8cc4e8', 'fill-outline-color': '#6daed9' }
      },
      {
        id: 'vec-waterway',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'waterway',
        layout: { visibility: vecVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#5da6d6',
          'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.8, 14, 2.2]
        }
      },
      {
        id: 'vec-roads-minor',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 10,
        filter: ['in', ['get', 'class'], ['literal', ['minor', 'service', 'track', 'path']]],
        layout: { visibility: vecVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['match', ['get', 'class'], 'path', '#8d5b34', 'track', '#9c7c58', '#ffffff'],
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.7, 15, 2.2]
        }
      },
      {
        id: 'vec-roads-major',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']]],
        layout: { visibility: vecVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['match', ['get', 'class'], ['motorway', 'trunk'], '#e59a3a', 'primary', '#f2bd57', '#ffffff'],
          'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0.9, 12, 2.6, 16, 5.5]
        }
      },
      {
        id: 'vec-places',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'village', 'hamlet']]],
        layout: {
          visibility: vecVis,
          'text-field': nameExpr,
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 6, 11, 12, 14, 15, 16],
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport'
        },
        paint: { 'text-color': '#1f2937', 'text-halo-color': '#ffffff', 'text-halo-width': 1.2 }
      },

      // ==================== 3. ALPSKA TOPO GPU ====================
      {
        id: 'at-bg',
        type: 'background',
        layout: { visibility: atVis },
        paint: { 'background-color': P.ground }
      },
      {
        id: 'at-landcover-grass',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        filter: ['==', ['get', 'class'], 'grass'],
        layout: { visibility: atVis },
        paint: { 'fill-color': P.demLow, 'fill-opacity': 0.52 }
      },
      {
        id: 'at-landcover-farmland',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        filter: ['==', ['get', 'class'], 'farmland'],
        layout: { visibility: atVis },
        paint: { 'fill-color': P.demMid, 'fill-opacity': 0.36 }
      },
      {
        id: 'at-landcover-rock',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        filter: ['in', ['get', 'class'], ['literal', ['rock', 'sand']]],
        layout: { visibility: atVis },
        paint: { 'fill-color': '#dbd2bc', 'fill-opacity': 0.55 }
      },
      {
        id: 'at-landcover-ice',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        filter: ['==', ['get', 'class'], 'ice'],
        layout: { visibility: atVis },
        paint: { 'fill-color': P.demHigh, 'fill-opacity': 0.85 }
      },
      {
        id: 'at-forest',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        filter: ['==', ['get', 'class'], 'wood'],
        layout: { visibility: atVis },
        paint: { 'fill-color': P.forest, 'fill-opacity': P.forestOpacity }
      },
      {
        id: 'at-landuse-residential',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landuse',
        minzoom: 10,
        filter: ['in', ['get', 'class'], ['literal', ['residential', 'suburb', 'neighbourhood']]],
        layout: { visibility: atVis },
        paint: { 'fill-color': '#ece4d2', 'fill-opacity': 0.58 }
      },
      {
        id: 'at-park-fill',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'park',
        layout: { visibility: atVis },
        paint: { 'fill-color': P.forest, 'fill-opacity': 0.14 }
      },
      {
        id: 'at-park-outline',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'park',
        minzoom: 9,
        layout: { visibility: atVis },
        paint: {
          'line-color': '#4d824b',
          'line-width': 1.1,
          'line-opacity': 0.55,
          'line-dasharray': [4, 3]
        }
      },

      // GPU Terrarium Hillshade (NW 315°, seamless scaling from DEM maxzoom 12 to Z19)
      {
        id: 'at-hillshade',
        type: 'hillshade',
        source: 'terrarium-dem',
        minzoom: 6,
        layout: { visibility: atVis },
        paint: {
          'hillshade-illumination-direction': 315,
          'hillshade-illumination-anchor': 'map',
          'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 6, 0.36, 10, 0.48, 13, 0.52, 16, 0.44],
          'hillshade-shadow-color': P.hsDark,
          'hillshade-highlight-color': P.demHigh,
          'hillshade-accent-color': P.hsMid
        }
      },

      // GPU Contours from maplibre-contour (20m minor + 100m index, exact skripta_v6.py colors)
      {
        id: 'at-contour-minor',
        type: 'line',
        source: 'contours',
        'source-layer': 'contours',
        minzoom: 12,
        filter: ['==', ['get', 'level'], 0],
        layout: { visibility: atVis, 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': P.contourMinor,
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.55, 13, 0.72, 15, 0.90],
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0.36, 12.8, 0.76, 14, 0.88]
        }
      },
      {
        id: 'at-contour-index',
        type: 'line',
        source: 'contours',
        'source-layer': 'contours',
        minzoom: 10,
        filter: ['>=', ['get', 'level'], 1],
        layout: { visibility: atVis, 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': P.contourIndex,
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.45, 11, 0.55, 12, 0.95, 13, 1.38, 15, 1.60],
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0.14, 11, 0.20, 12, 0.58, 13, 0.88, 14, 0.94]
        }
      },

      // Water bodies, seasonal/karst wetland basins & waterways — strictly ABOVE all landcover/landuse/forest/hillshade/contours
      {
        id: 'at-landcover-wetland',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        filter: ['==', ['get', 'class'], 'wetland'],
        layout: { visibility: atVis },
        paint: { 'fill-color': P.wetlandWater, 'fill-opacity': 0.72 }
      },
      {
        id: 'at-landcover-wetland-outline',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        minzoom: 9,
        filter: ['==', ['get', 'class'], 'wetland'],
        layout: { visibility: atVis },
        paint: { 'line-color': P.wetlandOutline, 'line-width': 0.75, 'line-opacity': 0.58 }
      },
      {
        id: 'at-landuse-water-basin',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landuse',
        filter: ['in', ['get', 'class'], ['literal', ['reservoir', 'basin']]],
        layout: { visibility: atVis },
        paint: { 'fill-color': P.lakeFill, 'fill-opacity': 0.92 }
      },
      {
        id: 'at-water-fill',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'water',
        layout: { visibility: atVis },
        paint: {
          'fill-color': ['case', ['==', ['get', 'intermittent'], 1], '#a1d1ee', P.lakeFill],
          'fill-opacity': 1
        }
      },
      {
        id: 'at-water-outline',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'water',
        minzoom: 7,
        layout: { visibility: atVis },
        paint: { 'line-color': P.lakeOutline, 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.55, 13, 1.25] }
      },
      {
        id: 'at-waterway-stream',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'waterway',
        minzoom: 11.5,
        filter: ['in', ['get', 'class'], ['literal', ['stream', 'ditch', 'drain']]],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.riverMinor,
          'line-width': ['interpolate', ['linear'], ['zoom'], 11.5, 0.65, 14, 1.25, 16, 1.7]
        }
      },
      {
        id: 'at-waterway-river',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'waterway',
        minzoom: 8,
        filter: ['in', ['get', 'class'], ['literal', ['river', 'canal']]],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.riverMajor,
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.8, 11, 1.5, 14, 2.6, 16, 3.6]
        }
      },

      // Buildings (skripta_v6.py OSM_C)
      {
        id: 'at-buildings',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'building',
        minzoom: 12.5,
        layout: { visibility: atVis },
        paint: {
          'fill-color': P.buildingFill,
          'fill-outline-color': P.buildingOutline,
          'fill-opacity': ['interpolate', ['linear'], ['zoom'], 12.5, 0.45, 13.5, 0.92]
        }
      },

      // National & regional borders
      {
        id: 'at-boundary-country',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'boundary',
        filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
        layout: { visibility: atVis, 'line-join': 'round' },
        paint: {
          'line-color': '#786248',
          'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1.1, 10, 2.0],
          'line-opacity': 0.72,
          'line-dasharray': [5, 2.5, 1.5, 2.5]
        }
      },

      // Hiking trails: continuous from Z10 (3D horizon LOD safe) with reinforced dark relief casing + bright yellow glow (#ffe531) + anti-aliased center
      // Mid-zoom [10, 14) layers read from alptopo-detail-trails; native openmaptiles layers start at Z13 (identical minzoom & trailFilter) so 3D distant LOD tiles never vanish or flicker.
      {
        id: 'at-trail-detail-casing',
        type: 'line',
        source: 'alptopo-detail-trails',
        minzoom: 10,
        maxzoom: 14,
        filter: trailFilter,
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#3a2d14',
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3.6, 11, 4.4, 12, 5.2, 13, 5.8, 14, 6.4],
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0.80, 12, 0.72, 14, 0.62]
        }
      },
      {
        id: 'at-trail-casing',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 13,
        filter: trailFilter,
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#3a2d14',
          'line-width': ['interpolate', ['linear'], ['zoom'], 13, 5.8, 14, 6.4, 16, 7.4],
          'line-opacity': 0.62
        }
      },
      {
        id: 'at-trail-detail-highlight',
        type: 'line',
        source: 'alptopo-detail-trails',
        minzoom: 10,
        maxzoom: 14,
        filter: trailFilter,
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.trailHighlight,
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.4, 11, 3.1, 12, 3.8, 13, 4.4, 14, 5.0],
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0.92, 12, 0.95, 14, 0.96]
        }
      },
      {
        id: 'at-trail-highlight',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 13,
        filter: trailFilter,
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.trailHighlight,
          'line-width': ['interpolate', ['linear'], ['zoom'], 13, 4.4, 14, 5.0, 16, 5.8],
          'line-opacity': 0.96
        }
      },
      {
        id: 'at-trail-detail-center-low',
        type: 'line',
        source: 'alptopo-detail-trails',
        minzoom: 10,
        maxzoom: 13,
        filter: trailFilter,
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.trailCenter,
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.05, 11, 1.15, 12, 1.25, 13, 1.35],
          'line-opacity': 0.88
        }
      },
      {
        id: 'at-trail-detail-dash',
        type: 'line',
        source: 'alptopo-detail-trails',
        minzoom: 13,
        maxzoom: 14,
        filter: trailFilter,
        layout: { visibility: atVis, 'line-cap': 'butt', 'line-join': 'round' },
        paint: {
          'line-color': P.trailCenter,
          'line-width': ['interpolate', ['linear'], ['zoom'], 13, 1.45, 14, 1.60],
          'line-dasharray': [3.4, 2.0]
        }
      },
      {
        id: 'at-trail-dash',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 13,
        filter: trailFilter,
        layout: { visibility: atVis, 'line-cap': 'butt', 'line-join': 'round' },
        paint: {
          'line-color': P.trailCenter,
          'line-width': ['interpolate', ['linear'], ['zoom'], 13, 1.45, 14, 1.60, 16, 1.85],
          'line-dasharray': [3.4, 2.0]
        }
      },

      // Forest tracks / Makadam (unified minzoom: 11 across detail & native openmaptiles with identical filter & width curve for continuous 2D/3D draping)
      {
        id: 'at-track-detail-casing',
        type: 'line',
        source: 'alptopo-detail-trails',
        minzoom: 11,
        maxzoom: 14,
        filter: ['==', ['get', 'class'], 'track'],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.trackCasing,
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.0, 12, 2.35, 13, 2.7, 14, 3.0, 16, 3.6]
        }
      },
      {
        id: 'at-track-casing',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 11,
        filter: ['==', ['get', 'class'], 'track'],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.trackCasing,
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.0, 12, 2.35, 13, 2.7, 14, 3.0, 16, 3.6]
        }
      },
      {
        id: 'at-track-detail-fill',
        type: 'line',
        source: 'alptopo-detail-trails',
        minzoom: 11,
        maxzoom: 14,
        filter: ['==', ['get', 'class'], 'track'],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.trackFill,
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.05, 12, 1.25, 13, 1.45, 14, 1.65, 16, 2.0]
        }
      },
      {
        id: 'at-track-fill',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 11,
        filter: ['==', ['get', 'class'], 'track'],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.trackFill,
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.05, 12, 1.25, 13, 1.45, 14, 1.65, 16, 2.0]
        }
      },

      // Village & rural roads: minor / unclassified / residential / service (skripta_v6.py casing #4a4a4a + fill #faf8f2)
      // Unified minzoom: 11 across alptopo-detail-roads (Z11..Z14 gap-fill) and native openmaptiles (Z11+) with identical filter & width curve
      {
        id: 'at-road-minor-detail-casing',
        type: 'line',
        source: 'alptopo-detail-roads',
        minzoom: 11,
        maxzoom: 14,
        filter: ['in', ['get', 'class'], ['literal', ['minor', 'unclassified', 'residential', 'service']]],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.roadMinorCasing,
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.1, 12, 2.5, 13, 3.0, 14, 3.6, 15, 4.2, 17, 5.6]
        }
      },
      {
        id: 'at-road-minor-casing',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 11,
        filter: ['in', ['get', 'class'], ['literal', ['minor', 'unclassified', 'residential', 'service']]],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.roadMinorCasing,
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.1, 12, 2.5, 13, 3.0, 14, 3.6, 15, 4.2, 17, 5.6]
        }
      },
      {
        id: 'at-road-minor-detail-fill',
        type: 'line',
        source: 'alptopo-detail-roads',
        minzoom: 11,
        maxzoom: 14,
        filter: ['in', ['get', 'class'], ['literal', ['minor', 'unclassified', 'residential', 'service']]],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.roadMinorFill,
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.2, 12, 1.45, 13, 1.8, 14, 2.25, 15, 2.75, 17, 3.9]
        }
      },
      {
        id: 'at-road-minor-fill',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 11,
        filter: ['in', ['get', 'class'], ['literal', ['minor', 'unclassified', 'residential', 'service']]],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.roadMinorFill,
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.2, 12, 1.45, 13, 1.8, 14, 2.25, 15, 2.75, 17, 3.9]
        }
      },

      // Local / connecting roads: tertiary (skripta_v6.py casing #303030 + fill #ffffff, minzoom: 9, 1.5–1.8px at Z10–Z11)
      // Unified across alptopo-detail-roads (Z10..Z14 gap-fill) and native openmaptiles (Z9+) with identical filter & width curve
      {
        id: 'at-road-tertiary-detail-casing',
        type: 'line',
        source: 'alptopo-detail-roads',
        minzoom: 9,
        maxzoom: 14,
        filter: ['==', ['get', 'class'], 'tertiary'],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.roadSecondaryCasing,
          'line-width': ['interpolate', ['linear'], ['zoom'], 9, 2.3, 10, 2.7, 11, 3.1, 13, 3.8, 15, 5.0, 17, 6.8]
        }
      },
      {
        id: 'at-road-tertiary-casing',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 9,
        filter: ['==', ['get', 'class'], 'tertiary'],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.roadSecondaryCasing,
          'line-width': ['interpolate', ['linear'], ['zoom'], 9, 2.3, 10, 2.7, 11, 3.1, 13, 3.8, 15, 5.0, 17, 6.8]
        }
      },
      {
        id: 'at-road-tertiary-detail-fill',
        type: 'line',
        source: 'alptopo-detail-roads',
        minzoom: 9,
        maxzoom: 14,
        filter: ['==', ['get', 'class'], 'tertiary'],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.roadSecondaryFill,
          'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1.25, 10, 1.5, 11, 1.8, 13, 2.3, 15, 3.4, 17, 4.9]
        }
      },
      {
        id: 'at-road-tertiary-fill',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 9,
        filter: ['==', ['get', 'class'], 'tertiary'],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.roadSecondaryFill,
          'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1.25, 10, 1.5, 11, 1.8, 13, 2.3, 15, 3.4, 17, 4.9]
        }
      },

      // Regional roads: secondary (skripta_v6.py casing #303030 + fill #ffffff, minzoom: 7.5 for crisp Z8+ visibility)
      {
        id: 'at-road-secondary-casing',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 7.5,
        filter: ['==', ['get', 'class'], 'secondary'],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.roadSecondaryCasing,
          'line-width': ['interpolate', ['linear'], ['zoom'], 7.5, 1.8, 9, 2.3, 11, 3.0, 13, 4.0, 15, 5.4, 17, 7.4]
        }
      },
      {
        id: 'at-road-secondary-fill',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 7.5,
        filter: ['==', ['get', 'class'], 'secondary'],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.roadSecondaryFill,
          'line-width': ['interpolate', ['linear'], ['zoom'], 7.5, 1.0, 9, 1.35, 11, 1.85, 13, 2.55, 15, 3.7, 17, 5.4]
        }
      },

      // Primary / Trunk / Motorway (skripta_v6.py casing #262626 + fill #d99b38, minzoom: 5.5 for Z6–Z8+ visibility)
      {
        id: 'at-road-primary-casing',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 5.5,
        filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.roadPrimaryCasing,
          'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1.8, 8, 2.4, 10, 3.2, 12, 4.2, 15, 6.2, 17, 8.6]
        }
      },
      {
        id: 'at-road-primary-fill',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 5.5,
        filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.roadPrimaryFill,
          'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1.0, 8, 1.4, 10, 2.0, 12, 2.75, 15, 4.4, 17, 6.4]
        }
      },

      // Railways
      {
        id: 'at-rail-casing',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 10,
        filter: ['in', ['get', 'class'], ['literal', ['rail', 'transit']]],
        layout: { visibility: atVis },
        paint: {
          'line-color': '#353535',
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.4, 14, 2.6]
        }
      },
      {
        id: 'at-rail-dash',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 10,
        filter: ['in', ['get', 'class'], ['literal', ['rail', 'transit']]],
        layout: { visibility: atVis },
        paint: {
          'line-color': '#ffffff',
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.8, 14, 1.5],
          'line-dasharray': [3, 3]
        }
      },

      // ==================== 4. ALPSKA TOPO LABELS (EXACT EXISTING ZOOM TIERS + UPRIGHT NOTO SANS) ====================
      // 4a) 100m Index Contour Elevation Numbers (<= 500 m scale: Z_L >= 13.5 => Z_ML >= 12.5)
      {
        id: 'at-contour-labels',
        type: 'symbol',
        source: 'contours',
        'source-layer': 'contours',
        minzoom: 12.5,
        filter: ['>=', ['get', 'level'], 1],
        layout: {
          visibility: atVis,
          'symbol-placement': 'line',
          'symbol-spacing': 320,
          'text-field': ['to-string', ['get', 'ele']],
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 12.5, 9.0, 14.5, 9.6, 16.5, 10.2],
          'text-keep-upright': true,
          'text-max-angle': 30,
          'text-padding': 8
        },
        paint: {
          'text-color': P.contourLabel,
          'text-halo-color': 'rgba(243, 239, 220, 0.88)',
          'text-halo-width': 1.4
        }
      },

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
          'text-color': '#c62828',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.8,
          'text-halo-blur': 0.3
        }
      },

      // 4b) Rivers (<= 2 km scale: Z_ML >= 10.5) & Streams (<= 500 m scale: Z_ML >= 12.6)
      {
        id: 'at-waterway-river-label',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'waterway',
        minzoom: 10.5,
        filter: ['all', ['in', ['get', 'class'], ['literal', ['river', 'canal']]], hasNameExpr],
        layout: {
          visibility: atVis,
          'symbol-placement': 'line',
          'symbol-spacing': 340,
          'text-field': nameExpr,
          'text-font': ['Noto Sans Italic'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 10.5, 10.4, 13, 11.4, 16, 12.8],
          'text-keep-upright': true,
          'text-max-angle': 35,
          'text-padding': 10
        },
        paint: { 'text-color': P.textRiver }
      },
      {
        id: 'at-waterway-stream-label',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'waterway',
        minzoom: 12.6,
        filter: ['all', ['==', ['get', 'class'], 'stream'], hasNameExpr],
        layout: {
          visibility: atVis,
          'symbol-placement': 'line',
          'symbol-spacing': 360,
          'text-field': nameExpr,
          'text-font': ['Noto Sans Italic'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 12.6, 9.6, 15, 10.8],
          'text-keep-upright': true,
          'text-max-angle': 35,
          'text-padding': 10
        },
        paint: { 'text-color': P.textStream }
      },

      // 4c) Lakes (<= 5 km scale: Z_ML >= 9.5)
      {
        id: 'at-water-label',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'water_name',
        minzoom: 9.5,
        filter: hasNameExpr,
        layout: {
          visibility: atVis,
          'text-field': nameExpr,
          'text-font': ['Noto Sans Italic'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 9.5, 11.4, 12, 12.8, 15, 14.6],
          'text-max-width': 8,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 12
        },
        paint: { 'text-color': P.textLake }
      },

      // 4d) Localities (<= 200 m scale: Z_ML >= 13.8)
      {
        id: 'at-place-locality',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        minzoom: 13.8,
        filter: ['all', ['in', ['get', 'class'], ['literal', ['locality', 'isolated_dwelling']]], hasNameExpr],
        layout: {
          visibility: atVis,
          'text-field': nameExpr,
          'text-font': ['Noto Sans Italic'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 13.8, 10.4, 16, 11.4],
          'text-max-width': 9,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 8
        },
        paint: { 'text-color': P.textLocality }
      },

      // 4e) Secondary POIs (visible from ~1 km scale: Z_ML >= 12 via alptopo-detail-pois, handing off seamlessly to openmaptiles at Z14)
      {
        id: 'at-poi-detail-minor',
        type: 'symbol',
        source: 'alptopo-detail-pois',
        minzoom: 12,
        maxzoom: 14,
        filter: ['in', ['coalesce', ['get', 'subclass'], ['get', 'class'], ''], ['literal', poiMedClasses]],
        layout: {
          visibility: atVis,
          'symbol-sort-key': poiMinorSortKeyExpr,
          'icon-image': poiIconExpr,
          'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.68, 14, 0.85],
          'icon-padding': 2,
          'icon-rotation-alignment': 'viewport',
          'icon-pitch-alignment': 'viewport',
          'text-field': nameExpr,
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 12, 9.8, 14, 10.6],
          'text-offset': [0, 1.4],
          'text-anchor': 'top',
          'text-max-width': 9,
          'text-optional': true,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 4
        },
        paint: { 'text-color': poiTextColorExpr }
      },
      {
        id: 'at-poi-minor',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'poi',
        minzoom: 14,
        filter: ['in', ['coalesce', ['get', 'subclass'], ['get', 'class'], ''], ['literal', poiMedClasses]],
        layout: {
          visibility: atVis,
          'symbol-sort-key': poiMinorSortKeyExpr,
          'icon-image': poiIconExpr,
          'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.85, 16, 0.98],
          'icon-padding': 2,
          'icon-rotation-alignment': 'viewport',
          'icon-pitch-alignment': 'viewport',
          'text-field': nameExpr,
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 14, 10.6, 16, 11.4],
          'text-offset': [0, 1.4],
          'text-anchor': 'top',
          'text-max-width': 9,
          'text-optional': true,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 4
        },
        paint: { 'text-color': poiTextColorExpr }
      },

      // 4f) Major Hiking POIs (huts, shelters, springs, viewpoints, camps, guideposts — visible from ~1 km scale: Z_ML >= 12)
      {
        id: 'at-poi-detail-major',
        type: 'symbol',
        source: 'alptopo-detail-pois',
        minzoom: 12,
        maxzoom: 14,
        filter: ['in', ['coalesce', ['get', 'subclass'], ['get', 'class'], ''], ['literal', poiMajorClasses]],
        layout: {
          visibility: atVis,
          'symbol-sort-key': poiMajorSortKeyExpr,
          'icon-image': poiIconExpr,
          'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.72, 14, 0.90],
          'icon-padding': 1,
          'icon-rotation-alignment': 'viewport',
          'icon-pitch-alignment': 'viewport',
          'text-field': nameExpr,
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10.2, 14, 11.2],
          'text-offset': [0, 1.55],
          'text-anchor': 'top',
          'text-max-width': 9,
          'text-optional': true,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 3
        },
        paint: { 'text-color': poiTextColorExpr }
      },
      {
        id: 'at-poi-major',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'poi',
        minzoom: 14,
        filter: ['in', ['coalesce', ['get', 'subclass'], ['get', 'class'], ''], ['literal', poiMajorClasses]],
        layout: {
          visibility: atVis,
          'symbol-sort-key': poiMajorSortKeyExpr,
          'icon-image': poiIconExpr,
          'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.90, 16, 1.05],
          'icon-padding': 1,
          'icon-rotation-alignment': 'viewport',
          'icon-pitch-alignment': 'viewport',
          'text-field': nameExpr,
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 14, 11.2, 16, 12.0],
          'text-offset': [0, 1.55],
          'text-anchor': 'top',
          'text-max-width': 9,
          'text-optional': true,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 3
        },
        paint: { 'text-color': poiTextColorExpr }
      },

      // 4g) Hamlets & Suburbs (<= 1 km scale: Z_ML >= 11.6)
      {
        id: 'at-place-hamlet',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        minzoom: 11.6,
        filter: ['all', ['in', ['get', 'class'], ['literal', ['hamlet', 'suburb']]], hasNameExpr],
        layout: {
          visibility: atVis,
          'icon-image': 'at-hamlet-dot',
          'icon-size': ['interpolate', ['linear'], ['zoom'], 11.6, 0.85, 15, 1.05],
          'icon-rotation-alignment': 'viewport',
          'icon-pitch-alignment': 'viewport',
          'text-field': nameExpr,
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 11.6, 11.4, 14, 12.8, 17, 14.0],
          'text-offset': [0, 0.72],
          'text-anchor': 'top',
          'text-max-width': 9,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 10
        },
        paint: { 'text-color': P.textHamlet }
      },

      // 4h) Mountain Peaks — All peaks visible by ~1 km scale (Z_ML >= 12), prominent summits even earlier, ~1.8x crisp 2x icons
      // Tier 3 (<= 1 km: Z_ML >= 12): all remaining named peaks & spot elevations
      {
        id: 'at-peak-tier3',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'mountain_peak',
        minzoom: 12,
        filter: ['all', ['<', peakEleNum, 850], ['any', hasNameExpr, ['>', peakEleNum, 0]]],
        layout: {
          visibility: atVis,
          'symbol-sort-key': ['-', 10000, peakEleNum],
          'icon-image': 'at-peak-2',
          'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.70, 14, 0.84, 16, 0.96],
          'icon-padding': 1,
          'icon-rotation-alignment': 'viewport',
          'icon-pitch-alignment': 'viewport',
          'text-field': peakLabelExpr,
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10.6, 15, 11.8, 17, 12.4],
          'text-offset': [0, 1.05],
          'text-anchor': 'top',
          'text-max-width': 8,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 4
        },
        paint: { 'text-color': P.textPeak }
      },
      // Tier 2 (<= 1.2 km: Z_ML >= 11.6): prominent named peaks 850–1199 m
      {
        id: 'at-peak-tier2',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'mountain_peak',
        minzoom: 11.6,
        filter: ['all', hasNameExpr, ['>=', peakEleNum, 850], ['<', peakEleNum, 1200]],
        layout: {
          visibility: atVis,
          'symbol-sort-key': ['-', 10000, peakEleNum],
          'icon-image': 'at-peak-2',
          'icon-size': ['interpolate', ['linear'], ['zoom'], 11.6, 0.72, 12, 0.76, 14, 0.90, 16, 1.02],
          'icon-padding': 1,
          'icon-rotation-alignment': 'viewport',
          'icon-pitch-alignment': 'viewport',
          'text-field': peakLabelExpr,
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 11.6, 10.6, 14, 11.6, 17, 12.6],
          'text-offset': [0, 1.05],
          'text-anchor': 'top',
          'text-max-width': 8,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 4
        },
        paint: { 'text-color': P.textPeak }
      },
      // Tier 1 (<= 2 km: Z_ML >= 10.5): dominant named summits >= 1200 m
      {
        id: 'at-peak-tier1',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'mountain_peak',
        minzoom: 10.5,
        filter: ['all', hasNameExpr, ['>=', peakEleNum, 1200]],
        layout: {
          visibility: atVis,
          'symbol-sort-key': ['-', 10000, peakEleNum],
          'icon-image': 'at-peak-1',
          'icon-size': ['interpolate', ['linear'], ['zoom'], 10.5, 0.68, 12, 0.78, 14, 0.92, 16, 1.05],
          'icon-padding': 1,
          'icon-rotation-alignment': 'viewport',
          'icon-pitch-alignment': 'viewport',
          'text-field': peakLabelExpr,
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 10.5, 11.2, 13, 12.2, 16, 13.4],
          'text-offset': [0, 1.1],
          'text-anchor': 'top',
          'text-max-width': 9,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 5
        },
        paint: { 'text-color': P.textPeak }
      },

      // 4i) Villages (<= 5 km scale: Z_ML >= 9.5)
      {
        id: 'at-place-village',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        minzoom: 9.5,
        filter: ['all', ['==', ['get', 'class'], 'village'], hasNameExpr],
        layout: {
          visibility: atVis,
          'symbol-sort-key': ['to-number', ['get', 'rank'], 50],
          'icon-image': 'at-village-dot',
          'icon-size': ['interpolate', ['linear'], ['zoom'], 9.5, 0.85, 14, 1.1],
          'icon-rotation-alignment': 'viewport',
          'icon-pitch-alignment': 'viewport',
          'text-field': nameExpr,
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 9.5, 12.0, 12, 13.4, 15, 15.0, 17, 16.0],
          'text-offset': [0, 0.78],
          'text-anchor': 'top',
          'text-max-width': 9,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 14
        },
        paint: { 'text-color': P.textVillage }
      },

      // 4j) Towns (major rank <= 8 at <= 10 km: Z_ML >= 8.5; all towns at <= 5 km: Z_ML >= 9.5)
      {
        id: 'at-place-town-all',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        minzoom: 9.5,
        filter: ['all', ['==', ['get', 'class'], 'town'], ['>', ['to-number', ['get', 'rank'], 50], 8], hasNameExpr],
        layout: {
          visibility: atVis,
          'symbol-sort-key': ['to-number', ['get', 'rank'], 30],
          'icon-image': 'at-town-dot',
          'icon-size': ['interpolate', ['linear'], ['zoom'], 9.5, 0.9, 14, 1.15],
          'icon-rotation-alignment': 'viewport',
          'icon-pitch-alignment': 'viewport',
          'text-field': nameExpr,
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 9.5, 14.2, 12, 16.0, 15, 17.8, 17, 19.0],
          'text-offset': [0, 0.85],
          'text-anchor': 'top',
          'text-max-width': 10,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 14
        },
        paint: { 'text-color': P.textTown }
      },
      {
        id: 'at-place-town-major',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        minzoom: 8.5,
        filter: ['all', ['==', ['get', 'class'], 'town'], ['<=', ['to-number', ['get', 'rank'], 50], 8], hasNameExpr],
        layout: {
          visibility: atVis,
          'symbol-sort-key': ['to-number', ['get', 'rank'], 10],
          'icon-image': 'at-town-dot',
          'icon-size': ['interpolate', ['linear'], ['zoom'], 8.5, 0.88, 13, 1.12],
          'icon-rotation-alignment': 'viewport',
          'icon-pitch-alignment': 'viewport',
          'text-field': nameExpr,
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 8.5, 14.0, 11, 15.6, 14, 17.4, 17, 19.0],
          'text-offset': [0, 0.85],
          'text-anchor': 'top',
          'text-max-width': 10,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 14
        },
        paint: { 'text-color': P.textTown }
      },

      // 4k) Cities (highest settlement priority at every zoom)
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
          'icon-size': ['interpolate', ['linear'], ['zoom'], 5, 0.85, 10, 1.05, 15, 1.2],
          'icon-rotation-alignment': 'viewport',
          'icon-pitch-alignment': 'viewport',
          'text-field': nameExpr,
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 5, 14.8, 9, 17.2, 13, 19.6, 17, 21.8],
          'text-offset': [0, 0.92],
          'text-anchor': 'top',
          'text-max-width': 10,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 14
        },
        paint: { 'text-color': P.textCity }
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
          'text-size': ['interpolate', ['linear'], ['zoom'], 3, 13.5, 6, 14.8, 8, 16.0],
          'text-letter-spacing': 0.14,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 20
        },
        paint: { 'text-color': P.textCountry }
      },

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

    return {
      version: 8,
      name: 'ViaPeak — Alpska Topo GPU',
      glyphs: glyphsUrl,
      sky: getTerrain3dSkySpec(opts.themeId || 'day'),
      sources,
      layers
    };
  }

  /**
   * Resolves automatic 3D DEM terrain activation/deactivation from live camera pitch.
   * Hysteresis:
   * - pitch > 10° -> enable 3D terrain & sky (avoids false activation during normal pinch-zoom)
   * - pitch < 3°  -> disable 3D terrain, and snap pitch cleanly to 0° once the gesture settles
   * - 3°..10°     -> preserve current state without flickering
   */
  function resolvePitchTerrainAction(pitchDeg, isTerrainActive, isGestureActive = false, opts = {}) {
    const p = Math.max(0, Number(pitchDeg) || 0);
    const active = !!isTerrainActive;
    const dragging = !!isGestureActive;
    const enableAt = opts.enablePitch != null ? Number(opts.enablePitch) : 10;
    const disableAt = opts.disablePitch != null ? Number(opts.disablePitch) : 3;

    if (p > enableAt) {
      return {
        enableTerrain: !active,
        disableTerrain: false,
        snapToZero: false,
        nextActive: true
      };
    }
    if (p < disableAt) {
      return {
        enableTerrain: false,
        disableTerrain: active,
        snapToZero: !dragging && p > 0,
        nextActive: false
      };
    }
    return {
      enableTerrain: false,
      disableTerrain: false,
      snapToZero: false,
      nextActive: active
    };
  }

  /**
   * Computes next MapLibre pitch from vertical middle-mouse drag delta (curY - prevY).
   * Dragging mouse UP (deltaY < 0) smoothly increases pitch toward maxPitch (default 70°);
   * dragging mouse DOWN (deltaY > 0) smoothly decreases pitch toward 0°.
   */
  function calcMiddleMousePitch(currentPitch, deltaY, opts = {}) {
    const cur = Math.max(0, Number(currentPitch) || 0);
    const dy = Number(deltaY) || 0;
    const maxPitch = opts.maxPitch != null ? Number(opts.maxPitch) : 70;
    const sensitivity = opts.sensitivity != null ? Number(opts.sensitivity) : 0.32;
    const next = cur - dy * sensitivity;
    return Math.max(0, Math.min(maxPitch, next));
  }

  /**
   * Computes simultaneous MapLibre bearing and pitch from middle-mouse drag deltas.
   * Horizontal drag (deltaX) smoothly rotates bearing (startBearing + deltaX * bearingSensitivity);
   * vertical drag (deltaY) smoothly adjusts pitch within [0, maxPitch].
   */
  function calcMiddleMouseCamera(baseBearing, basePitch, deltaX, deltaY, opts = {}) {
    const startBearing = Number(baseBearing) || 0;
    const dx = Number(deltaX) || 0;
    const bearingSens = opts.bearingSensitivity != null ? Number(opts.bearingSensitivity) : 0.35;
    const rawBearing = startBearing + dx * bearingSens;
    const bearing = normAngle180(rawBearing);
    const pitch = calcMiddleMousePitch(basePitch, deltaY, {
      maxPitch: opts.maxPitch != null ? opts.maxPitch : 70,
      sensitivity: opts.pitchSensitivity != null ? opts.pitchSensitivity : 0.32
    });
    return { bearing, pitch };
  }

  /**
   * Computes the compass needle SVG rotation (degrees) for a given map bearing.
   * When map bearing is +60° (clockwise), North points -60° (counterclockwise).
   */
  function calcNorthNeedleDeg(bearing) {
    const b = Number(bearing) || 0;
    const deg = normAngle180(-b);
    return Math.abs(deg) < 0.05 ? 0 : deg;
  }

  /**
   * Computes the strictly bearing-only state transition when the user clicks the North/Compass button.
   * Preserves center, zoom, pitch, locLock, and follow untouched; disables compass heading-up rotation (mapRot).
   */
  function computeNorthAlignState(state = {}, opts = {}) {
    const duration = opts.duration != null ? Math.max(0, Number(opts.duration)) : 300;
    return {
      easeToOpts: { bearing: 0, duration },
      nextMapRot: false,
      nextLocLock: !!(state && state.locLock),
      nextFollow: !!(state && state.follow),
      needleDeg: 0
    };
  }

  /**
   * Resolves the initial base layer ID on startup.
   * Always defaults to 'alptopo' (Alpska Topo) and falls back to 'alptopo' if legacy
   * OpenTopoMap ('topo' or legacy hike_lay_idx === '0') was previously stored.
   */
  function resolveInitialBaseLayerId(savedLayId, savedLegacyIdx, visibleIds = ['alptopo', 'vec', 'street', 'sat']) {
    const allowed = Array.isArray(visibleIds) && visibleIds.length ? visibleIds : ['alptopo'];
    const fallback = allowed.includes('alptopo') ? 'alptopo' : allowed[0];

    const idStr = typeof savedLayId === 'string' ? savedLayId.trim().toLowerCase() : '';
    if (idStr) {
      if (idStr === 'topo') return fallback;
      if (allowed.includes(idStr)) return idStr;
      return fallback;
    }

    if (savedLegacyIdx != null && String(savedLegacyIdx).trim() !== '') {
      const idx = parseInt(String(savedLegacyIdx), 10);
      const legacyMap = ['topo', 'vec', 'street', 'sat', 'alptopo'];
      if (Number.isFinite(idx) && idx >= 0 && idx < legacyMap.length) {
        const mapped = legacyMap[idx];
        if (mapped !== 'topo' && allowed.includes(mapped)) return mapped;
      }
    }

    return fallback;
  }

  /**
   * Computes camera padding and transition mode ('jumpTo' vs 'easeTo') for GPS follow.
   * Locks the user location arrow strictly in the lower third via fixed top padding
   * (`Math.round(viewportHeight * 0.35)`), and uses instant `jumpTo` on routine GPS
   * ticks / active navigation / heading-up so overlapping `easeTo` animations and
   * 60 FPS compass bearing updates never collide or cause the arrow to drift/bounce.
   */
  function computeGpsFollowCameraAction(opts = {}) {
    const calOn = !!(opts && opts.calOn);
    const viewportH = Math.max(200, Number(opts && opts.viewportHeight) || 800);
    const topPad = calOn ? 0 : Math.round(viewportH * 0.35);
    const padding = { top: topPad, bottom: 0, left: 0, right: 0 };
    const animateRequested = !!(opts && opts.animateRequested);
    const isGpsTick = !!(opts && opts.isGpsTick);
    const navActive = !!(opts && opts.navActive);
    const headingUp = !!(opts && opts.headingUp);
    const movedM = Number.isFinite(Number(opts && opts.movedM)) ? Number(opts.movedM) : 0;
    const curPadTop = Number.isFinite(Number(opts && opts.currentPaddingTop)) ? Number(opts.currentPaddingTop) : 0;
    const alreadyPadded = Math.abs(curPadTop - topPad) <= 2;

    let mode = animateRequested ? 'easeTo' : 'jumpTo';
    if (calOn) {
      mode = animateRequested ? 'easeTo' : 'jumpTo';
    } else if (isGpsTick) {
      // Routine GPS follow ticks use jumpTo so the red arrow stays rock-solid in the lower third
      if (!animateRequested || navActive || headingUp || movedM <= 120 || alreadyPadded) {
        mode = 'jumpTo';
      }
    }

    return {
      padding,
      mode,
      cancelPrev: true
    };
  }

  /**
   * Maps marker options onto a clean, low MapLibre DOM z-index band so that:
   * - Regular map markers: 5
   * - Emphasized / snapped markers: 8
   * - User location marker (red GPS arrow): 10
   * - Map tooltips & `.maplibregl-popup`: 30 (strictly ABOVE user location marker)
   * - App info cards (`#ip`, `#nav`, `#sheet`): >= 1050 (strictly ABOVE everything on `#map`)
   */
  function calcBridgeMarkerZIndex(opts = {}) {
    if (opts && opts.isTooltip) return 30;
    const off = Number(opts && opts.zIndexOffset) || 0;
    if ((opts && opts.isUserLocation) || off >= 900) return 10;
    if (off > 0) return 8;
    return 5;
  }


  /**
   * Returns true ONLY when the user explicitly opted into Glove Mode ('0' in localStorage).
   * Prevents accidental Glove Mode activation or startup flash when unset or in Touch Mode ('1').
   */
  function resolveInitialGloveMode(savedTouchVal) {
    return String(savedTouchVal ?? '') === '0';
  }

  /**
   * Pure visibility/text state machine for the main-screen "Poravnaj kompas" pill (#calPill).
   * Respects both permanent ("Ne prikazuj ponovo") and current-session dismissals.
   */
  function computeCompassPillState(opts = {}) {
    const mapRot = Boolean(opts.mapRot);
    const calOn = Boolean(opts.calOn);
    const calDone = Boolean(opts.calDone);
    const dismissedPermanently = Boolean(opts.dismissedPermanently);
    const dismissedSession = Boolean(opts.dismissedSession);
    if (!mapRot || calOn || dismissedPermanently || dismissedSession) {
      return { visible: false, warn: false, text: '' };
    }
    const driftDeg = opts.driftDeg != null && Number.isFinite(Number(opts.driftDeg))
      ? Number(opts.driftDeg)
      : null;
    const sensAcc = opts.sensAcc != null && Number.isFinite(Number(opts.sensAcc))
      ? Number(opts.sensAcc)
      : null;
    const badAcc = !calDone && sensAcc != null && (sensAcc < 0 || sensAcc > 35);
    if (driftDeg != null) {
      const r = Math.round(driftDeg);
      const signed = (r > 0 ? '+' : '') + r + '°';
      return { visible: true, warn: true, text: 'Poravnaj kompas · skrenuto ' + signed };
    }
    if (badAcc) {
      return { visible: true, warn: true, text: 'Poravnaj kompas' };
    }
    if (calDone) {
      return { visible: true, warn: false, text: 'Poravnano' };
    }
    return { visible: false, warn: false, text: '' };
  }

  /**
   * Pure 4-state resolver for the unified smart GPS/Compass navigation button (#tLocBtn):
   * - State A ('free-rot'):       !gpsFollow && Math.abs(normBearing) > 2  -> white + live rotating compass needle
   * - State B ('free-north'):     !gpsFollow && Math.abs(normBearing) <= 2 -> white + GPS crosshair
   * - State C ('follow-north'):   gpsFollow && !headingUp                  -> green + white GPS crosshair
   * - State D ('follow-heading'): gpsFollow && headingUp                   -> green + white/red compass icon
   */
  function resolveSmartNavButtonState(opts = {}) {
    const gpsFollow = !!(opts && (opts.locLock || opts.follow));
    const headingUp = !!(opts && opts.mapRot);
    const threshold = opts && opts.bearingThreshold != null ? Math.max(0, Number(opts.bearingThreshold)) : 2;
    const normBearing = normAngle180(Number(opts && opts.bearing) || 0);
    const isRotated = Math.abs(normBearing) > threshold;
    const needleDeg = calcNorthNeedleDeg(normBearing);

    if (!gpsFollow) {
      if (isRotated) {
        return {
          state: 'free-rot',
          code: 'A',
          variant: 'white',
          icon: 'compass-needle',
          needleDeg,
          isRotated: true,
          label: 'Poravnaj kartu na sjever'
        };
      }
      return {
        state: 'free-north',
        code: 'B',
        variant: 'white',
        icon: 'gps-target',
        needleDeg: 0,
        isRotated: false,
        label: 'Moja lokacija (centriraj na GPS)'
      };
    }

    if (!headingUp) {
      return {
        state: 'follow-north',
        code: 'C',
        variant: 'green',
        icon: 'gps-target-active',
        needleDeg: 0,
        isRotated: false,
        label: 'GPS praćenje · Sjever gore (dodirni za Kompas)'
      };
    }

    return {
      state: 'follow-heading',
      code: 'D',
      variant: 'green',
      icon: 'compass-active',
      needleDeg,
      isRotated,
      label: 'GPS + Kompas aktivan (dodirni za Sjever gore)'
    };
  }

  /**
   * Pure click transition planner for the unified 4-state smart navigation button (#tLocBtn).
   */
  function computeSmartNavButtonAction(opts = {}) {
    const current = resolveSmartNavButtonState(opts);
    const duration = opts && opts.duration != null ? Math.max(0, Number(opts.duration)) : 300;

    if (current.state === 'free-rot') {
      return {
        fromState: 'free-rot',
        action: 'align-north-only',
        nextLocLock: false,
        nextFollow: false,
        nextMapRot: false,
        centerOnUser: false,
        lowerThird: false,
        preservePitch: true,
        easeToOpts: { bearing: 0, duration },
        expectedNextState: 'free-north'
      };
    }

    if (current.state === 'free-north') {
      return {
        fromState: 'free-north',
        action: 'enable-follow-north',
        nextLocLock: true,
        nextFollow: false,
        nextMapRot: false,
        centerOnUser: true,
        lowerThird: true,
        preservePitch: true,
        easeToOpts: null,
        expectedNextState: 'follow-north'
      };
    }

    if (current.state === 'follow-north') {
      return {
        fromState: 'follow-north',
        action: 'enable-heading-up',
        nextLocLock: true,
        nextFollow: false,
        nextMapRot: true,
        centerOnUser: true,
        lowerThird: true,
        preservePitch: true,
        easeToOpts: null,
        expectedNextState: 'follow-heading'
      };
    }

    return {
      fromState: 'follow-heading',
      action: 'disable-heading-up-keep-follow',
      nextLocLock: true,
      nextFollow: false,
      nextMapRot: false,
      centerOnUser: false,
      lowerThird: true,
      preservePitch: true,
      easeToOpts: { bearing: 0, duration },
      expectedNextState: 'follow-north'
    };
  }

  /**
   * Computes the automatic navigation state immediately on map dragstart:
   * disables GPS follow and Heading-Up, resolving immediately to State A (rotated) or State B (north).
   */
  function computeDragStartNavState(bearing, bearingThreshold = 2) {
    return {
      nextLocLock: false,
      nextFollow: false,
      nextMapRot: false,
      buttonState: resolveSmartNavButtonState({
        locLock: false,
        follow: false,
        mapRot: false,
        bearing,
        bearingThreshold
      })
    };
  }

  /**
   * Resolves the initial radius in meters when launching the single-window Radius tool
   * directly without an intermediate keypad sheet.
   */
  function resolveInitialRadiusMeters(savedStr, currentRadiusM) {
    const cur = Number(currentRadiusM);
    if (Number.isFinite(cur) && cur >= 10) {
      return Math.min(500000, Math.max(10, Math.round(cur)));
    }
    const parsed = parseInt(String(savedStr == null ? '' : savedStr).trim(), 10);
    if (Number.isFinite(parsed) && parsed >= 10) {
      return Math.min(500000, Math.max(10, parsed));
    }
    return 500;
  }

  /**
   * Adjusts an active radius in clean human-friendly increments for inline +/- controls.
   */
  function stepRadiusMeters(currentM, dir) {
    const cur = resolveInitialRadiusMeters(null, currentM);
    const sign = dir < 0 ? -1 : 1;
    let step;
    if (sign < 0) {
      step = cur <= 500 ? 50 : (cur <= 2000 ? 100 : (cur <= 10000 ? 500 : 1000));
    } else {
      step = cur < 500 ? 50 : (cur < 2000 ? 100 : (cur < 10000 ? 500 : 1000));
    }
    const next = Math.round((cur + sign * step) / step) * step;
    return Math.min(500000, Math.max(50, next));
  }

  /**
   * Resolves what should happen when the Radius control window is dismissed via
   * outside click, Escape, browser Back (popstate), green confirm button, or red Off button.
   */
  function resolveRadiusPanelDismissAction(opts = {}) {
    const { trigger = 'outside', inputVal = null, currentRadiusM = 500 } = opts;
    if (trigger === 'off') {
      return { closePanel: true, clearCircle: true, applyRadiusM: null, popHistory: true };
    }
    if (trigger === 'confirm') {
      const parsed = parseInt(String(inputVal == null ? '' : inputVal).trim(), 10);
      const valid = Number.isFinite(parsed) && parsed >= 10
        ? Math.min(500000, Math.max(10, parsed))
        : resolveInitialRadiusMeters(null, currentRadiusM);
      return { closePanel: true, clearCircle: false, applyRadiusM: valid, popHistory: true };
    }
    if (trigger === 'popstate') {
      return { closePanel: true, clearCircle: false, applyRadiusM: null, popHistory: false };
    }
    return { closePanel: true, clearCircle: false, applyRadiusM: null, popHistory: true };
  }

  /**
   * Formats sunset / darkness ("Mrak") indicator for the trail navigation banner so it is
   * always visible when astronomical times are valid and cleanly omitted when unavailable.
   */
  function buildTrailNavSunDisplay(opts = {}) {
    const { etaMs, sunsetMs, duskMs, hasFix, fmtHm } = opts;
    const format = typeof fmtHm === 'function'
      ? fmtHm
      : (ms => {
          const d = new Date(ms);
          return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
        });
    const hasSs = Number.isFinite(sunsetMs);
    const hasDusk = Number.isFinite(duskMs);
    if (!hasSs && !hasDusk) return { text: '', tone: '' };
    if (hasFix && Number.isFinite(etaMs)) {
      if (hasDusk && etaMs > duskMs) {
        return { text: 'Mrak ' + format(duskMs), tone: 'danger' };
      }
      if (hasSs && etaMs > sunsetMs) {
        return { text: 'Zalazak ' + format(sunsetMs), tone: 'warn' };
      }
    }
    const darkMs = hasDusk ? duskMs : sunsetMs;
    return { text: 'Mrak ' + format(darkMs), tone: 'info' };
  }

  return {
    ALPTOPO_QGIS_PALETTE,
    ALPTOPO_GLYPHS_REMOTE_URL,
    ALPTOPO_GLYPH_FONTS,
    ALPTOPO_GLYPH_RANGES,
    enumerateAlpTopoGlyphUrls,
    getTerrain3dSkySpec,
    buildAlpTopoMapLibreStyle,
    resolvePitchTerrainAction,
    calcMiddleMousePitch,
    calcMiddleMouseCamera,
    calcNorthNeedleDeg,
    computeNorthAlignState,
    resolveInitialBaseLayerId,
    computeGpsFollowCameraAction,
    calcBridgeMarkerZIndex,
    buildGeodeticCircleRing,
    buildRadiusGeoJson,
    resolveInitialGloveMode,
    computeCompassPillState,
    resolveSmartNavButtonState,
    computeSmartNavButtonAction,
    computeDragStartNavState,
    normAngle180,
    normAngle360,
    shouldRestartGpsWatch,
    getTrailReturnPointer,
    alpTopoHypsometricRgb,
    computeAlpTopoReliefRgba,
    sampleDemBicubic,
    extractDemContours,
    classifyAlpTopoPoi,
    classifyAlpTopoRoad,
    pickVisibleLineLabelAnchor,
    getAlpTopoZoomStyle,
    getAlpTopoContourStyle,
    computeLakeCenterLabel,
    computeFixedLakeAnchor,
    filterAlpTopoPeaksByScale,
    filterAlpTopoPlacesByScale,
    resolveViewportVectorSlots,
    isTerrain3dFreeMode,
    classifyTwoFingerGesture,
    calcTerrain3dExag,
    calcTerrain3dCameraMatrices,
    projectWorldTo3dScreen,
    stepTerrain3dCamera,
    calcTerrain3dLodPlan,
    getTerrain3dLayerStyle,
    dedupeViewportFeatures,
    computeCompassCalibrationOffset,
    applyCompassHeading,
    calcDeviceOrientationHeading,
    calcSunPosition,
    calcMoonPosition,
    calcPolarisPosition,
    getSkyCalibrationOptions,
    APP_THEMES,
    resolveAppTheme,
    nextAppTheme,
    ROUTE_PROFILES,
    BALKAN_MOUNTAINS,
    BALKAN_PEAKS,
    decodeTerrariumElev,
    latLngToTilePx,
    decodeMvtMountainPeaks,
    decodeMvtVectorTile,
    WORLD_OFFLINE_CONTINENTS,
    WORLD_OFFLINE_CATALOG,
    detectCountryAtPoint,
    enumerateBboxTiles,
    enumerateBboxTilesWithHalo,
    planCountryOfflineDownload,
    ALPTOPO_DEM_SOURCE,
    ALPTOPO_VEC_SOURCE,
    makeCanonicalTileCacheKey,
    parseCanonicalTileCacheKey,
    isValidCachedTilePayload,
    makeRenderedTileCacheKey,
    resolveTileLoadStrategy,
    createCancellableFetchPool,
    computeRotatedViewportPixelBounds,
    ALPTOPO_OFFLINE_PRESETS,
    WORLD_COUNTRY_REGIONS,
    getCountryRegions,
    findAlpTopoItem,
    searchAlpTopoCatalog,
    planAlpTopoCountryDownload,
    extractFontAssetUrlsFromCss,
    createAdaptiveDownloadController,
    formatEtaShort,
    calcDownloadRateAndEta,
    computeTopoRegionTileKeys,
    computeDeletableTopoTileKeys,
    calcHorizonZoomFov,
    stepHorizonZoom,
    computeFrameSelectionBounds,
    calcHorizonSamplingSpec,
    calcHorizonElevationAngle,
    shadeHorizonTerrainPixel,
    extractHorizonRidgeChains,
    computeHorizonProfile,
    sampleHorizonRidgeAngle,
    checkHorizonVisibility,
    projectHorizonTargets,
    calcHorizonPitchRange,
    calcHorizonViewReachM,
    layoutHorizonLabels,
    formatHorizonTargetDetails,
    buildHorizonVisibleList,
    getRouteProfile,
    calcRouteEtaMs,
    fmtDurationShort,
    calcRecElapsedMs,
    calcScaleBar,
    formatSosText,
    estimateTileCount,
    getActiveToolLabel,
    resolveMenuButtonAction,
    resolveMenuBackAction,
    resolveMenuSlideRelease,
    buildDirectSegment,
    shouldHoldWakeLock,
    computeElevationProfile,
    stepGloveSearchNav,
    resolveRouteOrigin,
    shouldOfferRouteAlternatives,
    findBestRouteSnap,
    buildRouteGpxXml,
    calcRouteSlopePct,
    findNearestPointIdx,
    parseBrouterTurns,
    parseOsrmTurns,
    normalizeTurnLanes,
    selectActiveLaneGuidance,
    shouldHideCarNavStatusStrip,
    extractFallbackTurns,
    mergeSegmentTurns,
    fmtTurnDist,
    getNextTurn,
    shouldAutoOled,
    shouldWakeOledForNav,
    shouldWarnOnBackground,
    sliceRemainingRoute,
    shouldTriggerReroute,
    pickRerouteTarget,
    spliceRerouteTail,
    slopeColorForPct,
    buildSlopeColoredSegments,
    getTouchOkButtonState,
    getTouchActionButtonState,
    getTouchToolButtonState,
    calcRotatedCrossPoint,
    resolveFrozenMenuPoint,
    resolveQuickCatToggle,
    SEARCH_QUICK_CATS,
    CAR_AUTO_ZOOM_PAUSE_MS,
    CAR_SNAP_IN_M,
    CAR_SNAP_OUT_M,
    CAR_BEARING_LOCK_SPEED_MPS,
    shortestAngleDelta,
    lerpAngleDeg,
    computeInitialCarNavHeading,
    resolveCarNavViewModeConfig,
    computeCarNavPadding,
    snapCarToRoute,
    createCarNavInterpolator,
    pushCarNavGpsTarget,
    setCarNavInterpolatorTargets,
    stepCarNavInterpolator,
    calcCarSpeedZoomTarget,
    stepCarAutoZoom,
    getCategorySearchPlan,
    resolveSearchRefPoint,
    buildSearchDedupKey,
    parseCoordinateQuery,
    parseSafeSearchCoord,
    parseGeoJsonLonLat,
    isEditDistanceOne,
    scoreSearchResult,
    rankAndDedupeSearchResults,
    shouldRunComboAnchorSearch,
    destinationPoint,
    buildProtractorSpec,
    calcHeadingRayGeometry,
    resolveNavTurns,
    getNavSoundPattern,
    WEATHER_MODELS,
    aggregateWeatherHour,
    stepGloveWeatherNav,
    formatWeatherPlaceName,
    decodePolyline6,
    buildValhallaRequest,
    snapRoundaboutAngle,
    calcRoundaboutExitAngle,
    buildRoundaboutIconSpec,
    parseValhallaTurns,
    extractRouteCorridorLabel,
    rankRouteAlternatives,
    parseTravelPlace,
    shouldPollTravelPlace,
    evaluateTravelPlaceChange,
    formatWeatherSearchResults,
    insertRouteWaypoint,
    sampleDemBSpline,
    extractAlpTopoDetailGeoJson,
    formatSegmentDistanceLabel,
    buildRoadSegmentDistanceLabels,
    resolveInitialRadiusMeters,
    stepRadiusMeters,
    resolveRadiusPanelDismissAction,
    buildTrailNavSunDisplay,
    buildNavDestinationTexts
  };
})();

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
export * from './js/math/route-core.js';
export * from './js/math/route-geometry.js';
export * from './js/math/roundabout.js';
export * from './js/math/turns-parse.js';
export * from './js/math/turns-nav.js';
export * from './js/math/car-snap.js';
export * from './js/math/car-motion.js';
export * from './js/math/mvt-peaks.js';
export * from './js/math/mvt-decoder.js';
export * from './js/math/road-labels.js';
export * from './js/math/offline-catalog.js';
export * from './js/math/offline-tiles.js';
export * from './js/math/offline-cache.js';
export * from './js/math/horizon-catalog.js';
export * from './js/math/horizon-profile.js';
export * from './js/math/horizon-targets.js';
export * from './js/math/horizon-layout.js';
export * from './js/math/alptopo-relief.js';
export * from './js/math/alptopo-contours.js';
export * from './js/math/alptopo-classify.js';
export * from './js/math/alptopo-labels.js';
export const HikeMath = api;
export default api;






