# ViaPeak — Arhitektura projekta

> **OBAVEZNO PRAVILO PROJEKTA (DO 350 LINIJA KODA):**
> Nijedan novi JS modul ne smije preći **350 linija koda**. Postojeći veliki fajlovi koji su već preko 350 linija (npr. `js/app-ui.js`, `js/app-core.js`, `js/app-nav.js`, `js/app-search.js`, `js/app-offline.js`) **ne smiju rasti novom poslovnom logikom** — svaka nova samostalna logika mora se odmah izdvojiti u mali, fokusiran ESM modul (strogo `<= 350` linija), uz obavezno ažuriranje `sw.js` (`PRECACHE`) i ovog `ARCHITECTURE.md` fajla.

ViaPeak je offline-first planinarska i GPS navigaciona web/PWA aplikacija (zero-bundler arhitektura, spremna za web i Capacitor mobilne pakete).

## 1. Pregled glavnih fajlova

### Glavni folder
- `index.html` — Glavni HTML ulaz aplikacije koji definiše strukturu ekrana, HUD elemenata, menija i redoslijed učitavanja stilova i skripti.
- `server.js` — Express server koji servira statičke fajlove aplikacije (`index.html`, `css/`, `js/`, `icons/`, `sw.js`, `hike-math.js`) na portu 3000.
- `sw.js` — Service Worker zadužen za PWA keširanje aplikacije i trajno offline čuvanje vektorskih (MVT), DEM i font fajlova.
- `hike-math.js` — Čist ESM barrel ulaz bez poslovne logike (završeno svih 14 koraka modularizacije); uvozi i re-exportuje module iz `js/math/` i izlaže globalni `globalThis.HikeMath`.
- `manifest.json` — PWA manifest sa nazivom, temom i ikonicama za instalaciju aplikacije na uređaj.
- `package.json` — Konfiguracija npm projekta, zavisnosti (`express`, `maplibre-gl`, `maplibre-contour`) i skripte za pokretanje i testove.
- `capacitor.config.json` — Konfiguracija za pakovanje aplikacije u nativni Android/iOS build putem Capacitora.
- `scripts/prepare-mobile.mjs` — Skripta koja kopira produkcijske web fajlove u `./www` folder za `npx cap sync`.
- `hike-math.test.mjs` — Automatski Node.js unit testovi za logiku i proračune u `hike-math.js`.
- `server.test.mjs` — Automatski HTTP testovi za provjeru ruta i zaglavlja u `server.js`.
- `metadata.json` — Metapodaci aplikacije (naziv, opis i potrebne dozvole poput geolokacije).
- `README.md` / `MOBILE_BUILD.md` — Osnovna dokumentacija projekta i uputstvo za izradu mobilnih verzija.

### `js/` (Aplikacioni moduli)
- `js/bridge/geometry.js` (199 linija) — Geometrijski primitivi mosta (`Point`, `Bounds`, `LatLng`, `LatLngBounds`, sigurni parser koordinata, Web Mercator projekcija i geodetski krug; Nivo 0, bez internih zavisnosti).
- `js/bridge/protocols.js` (293 linije) — Cache-First MapLibre protokoli (`alptopo-vec`, `alptopo-glyph`, `alptopo-terrain-dem`, `hike-raster`, `maplibre-contour` DemSource), `cachedDemGetTile`, `fetchMvtTileBuffer`, `fetchGlyphTile`, `loadDetailTileFeatures` i `getDemSource` (Nivo 0, bez internih zavisnosti).
- `js/bridge/sprites.js` (260 linija) — Proceduralne high-DPI Alpska Topo canvas ikonice i POI/vrh sprite-ovi (`makeCanvasIcon`, `registerAlpTopoSprites`; Nivo 0, bez internih zavisnosti).
- `js/bridge/overlays.js` (236 linija) — Klase slojeva i GeoJSON overlay-a mosta (`BaseLayerHandle`, `GeoOverlay`, `LayerGroup`; Nivo 1, koristi samo `geometry.js`).
- `js/bridge/marker.js` (245 linija) — DOM marker i tooltip klasa (`DomMarker`; Nivo 1, koristi samo `geometry.js`).
- `js/bridge/detail-sync.js` (248 linija) — Sinhronizacija detaljnih Alpska Topo Z13/Z14 staza, cesta, POI tačaka i oznaka dužine dionica (`scheduleDetailSync`, `syncAlpTopoDetail`, `scheduleSegDistSync`, `syncSegDistances`; Nivo 1, koristi samo `protocols.js`).
- `js/bridge/map-layers.js` (188 linija) — Upravljanje vidljivošću slojeva i grupa slojeva (`LAYER_GROUPS`, `syncBodyClass`, `applyLayerVisibilities`), osvježavanje GeoJSON overlay/radius izvora (`scheduleOverlaySync`, `flushOverlays`, `flushRadius`, `setRadiusGeoJson`, `clearRadiusGeoJson`) i mount/unmount logika slojeva (`mountChildLayer`, `unmountChildLayer`, `addLayer`, `removeLayer`, `hasLayer`, `eachLayer`; Nivo 0, bez internih zavisnosti).
- `js/bridge/camera-base.js` (300 linija) — Osnovne metode kamere, stanja 3D/pitch/bearing, paddinga, projekcija i promjene veličine (`getZoom`, `getMaxZoom`, `getMinZoom`, `getCenter`, `getBounds`, `getSize`, `getBearing`, `isZoomAnimating`, `setTerrain3dState`, `setTerrainTransitionLock`, `clearPendingBearing`, `setPitchDragging`, `isPitchDragging`, `isManualRotating`, `isTerrainTransitioning`, `clearFollowPadding`, `setView`, `zoomTo`, `setZoom`, `zoomIn`, `zoomOut`, `panTo`, `panBy`, `fitBounds`, `setBearing`, `alignNorth`, `project`, `unproject`, `latLngToContainerPoint`, `containerPointToLatLng`, `latLngToLayerPoint`, `layerPointToLatLng`, `invalidateSize`; Nivo 1, koristi samo `geometry.js`).
- `js/bridge/camera-carnav.js` (166 linija) — Kamera za auto-navigaciju sa 2D/3D prelazima terena i 60 FPS okvirima (`setCarNavCamera`, `jumpCarNavFrame`; Nivo 1, koristi samo `geometry.js`).
- `js/bridge/map-events.js` (164 linije) — Vezivanje MapLibre/DOM događaja (`bindMapEvents`) i interni event emitter (`on`, `off`, `fire`; Nivo 1, koristi samo `geometry.js` i `sprites.js`).
- `js/bridge/map-adapter.js` (260 linija) — Klasa `MapLibreAdapter` (konstruktor, inicijalizacija MapLibre instance, watchdog oporavka vektorskih pločica i tanke delegacije ka Nivo 0/1 modulima; Nivo 2).
- `js/maplibre-bridge.js` (93 linije) — Čist ESM barrel WebGL/GPU mosta nad MapLibre GL JS (završeno svih 10 koraka modularizacije; uvozi javne primitive i `MapLibreAdapter` iz `js/bridge/*`) koji sklapa i izlaže kompatibilan `window.L` / `window.MapLibreBridge` API karte, markera, slojeva i cache-first offline protokola.
- `js/app-core.js` — Jezgro aplikacije: inicijalizacija karte, IndexedDB skladište, GPS praćenje, osnovni geo alati i SVG ikonice.
- `js/app-alptopo.js` — Podrška za podrazumijevani Alpska Topo WebGL sloj i čišćenje zastarjelog CPU keša pločica.
- `js/app-search.js` — Pretraga mjesta i koordinata, lokalni indeks, uvoz/izvoz GPX ruta, backup podataka i snimanje traga.
- `js/offline/state.js` (177 linija) — Dijeljeno stanje (`offState`), konstante preuzimanja, lijeni getteri keš/URL konstanti (`getOffFontCacheName`, `getOffFontCssUrl`, `getOffDemUrl`, `getOffMvtCacheName`, `getOffDemCacheName`) i Nivo 0 pomoćne funkcije offline sistema (`offMvtCanonKey`, `offDemCanonKey`, `offIsValidTileRes`, `offAbortCtrls`, `offIsDownloading`, `offCallWakeLock`, `offFormatProgStatsHtml`, `offGetActiveDownloadSummary`, `offSyncBgPill`, `offClearAlpMemoryCaches`; Nivo 0, bez internih zavisnosti).
- `js/offline/storage.js` (177 linija) — `localStorage` metapodaci preuzetih država i Topo okvira (`offLoadAlpCountriesMeta`, `offSaveAlpCountriesMeta`, `offLoadTopoRegions`, `offSaveTopoRegions`), imenovanje/formatiranje (`offAutoAlpFrameName`, `offExtractOfmVer`, `offFormatVerDate`, `offDetectCurrentCountry`, `offPresetShortLabel`, `offFormatMb`, `offMenuSubtitle`) i sigurno brisanje pločica uz očuvanje zajedničkih (`offCollectKeepTileSets`, `offPurgeAlpTilesForBbox`; Nivo 1, koristi samo `state.js`).
- `js/offline/fetch.js` (190 linija) — Otkazivi HTTP fetch sa dvostrukim timeoutom (`offFetchWithTimeout`), otkazivo čekanje (`offSleepCancellable`), adaptivni 429/503 retry (`offFetchWithRetry`) i pre-keširanje fontova/SDF glifova/TileJSON-a (`offCacheAlpFontsAndStyle`; Nivo 1, koristi samo `state.js`).
- `js/offline/pipeline.js` (334 linije) — 3-fazni adaptivni Alpska Topo download pipeline (`offRunAlpTopoPipeline`: Faza 0 fontovi/stil, O(1) pre-indeks keša, Faza 1 MVT 6 workera, Faza 2 DEM 8 workera, Faza 3 repair runde, live brzina/ETA i `gMvtTrackPut`; Nivo 2, koristi `state.js`, `storage.js` i `fetch.js`).
- `js/offline/hub-cards.js` (167 linija) — HTML rendereri kartica preuzetih okvira, država i regija u Offline Mape Hubu (`offRenderTopoRegionCard`, `offRenderAlpItemCard`; Nivo 2, koristi `state.js` i `storage.js`).
- `js/offline/hub-ui.js` (303 linije) — Prikaz, pretraga, navigacija, Glove fokus, otvaranje sloja i brisanje paketa u Offline Mape Hubu (`offCheckWorldUpdates`, `offHubFocusItems`, `offHubHighlight`, `offHubActivate`, `offSyncTabButtons`, `offHubClose`, `offOpenCountryRegions`, `offEnsureAlpTopoLayer`, `offSwitchToAlpTopo`, `offShowTopoRegion`, `offDeleteTopoRegionAsk`, `offDeleteTopoRegionYes`, `offDeleteAlpCountryAsk`, `offDeleteAlpCountryYes`, `offHubRender`, `offHubSearch`; Nivo 3, koristi `state.js`, `storage.js` i `hub-cards.js`).
- `js/app-offline.js` — ESM kontroler (`type="module"`, Korak 4/6 modularizacije u `js/offline/`) Offline Mape Huba za preuzimanje Alpska Topo karata po državama, regijama i ručnom Topo okviru (uvozi `js/offline/state.js`, `js/offline/storage.js`, `js/offline/pipeline.js` i `js/offline/hub-ui.js` i izlaže javni `window.*` ugovor).
- `js/app-nav.js` — Kompas sa WMM-2025 deklinacijom, planer ruta, turn-by-turn navigacija, markeri, razmjer, zalazak sunca i SOS.
- `js/app-ui.js` — Kontroler dodirnog i rukavica (glove) režima, glavnog menija, 5-dnevne vremenske prognoze i PWA/nativnog mosta.
- `js/horizon/state.js` (76 linija) — Dijeljeno stanje (`hz`), konstante (`G_HORIZ_FOV`, `G_HORIZ_DEFAULT_ZOOM`, `G_HORIZ_DEFAULT_FOV`) i Nivo 0 pomoćne funkcije 2.5D horizonta (`gHorizDirTxt`, `gGetHorizonSamplingSpec`, `gBuildHorizonPanoCanvas`, `gHorizSyncFitBtn`, `gHorizSyncCompBtn`; Nivo 0, bez internih zavisnosti).
- `js/horizon/dem.js` (149 linija) — Dual-resolution Terrarium DEM keš pločica (`gDemTileCache`, `G_DEM_ZOOM_NEAR`, `G_DEM_ZOOM_FAR`, `G_DEM_CACHE_NAME`), dekoder i progresivni učitavač/uzorkivač visina (`gSampleDemElevAtZoom`, `gSampleDemElev`, `gDecodeDemBlob`, `gLoadDemTile`, `gLoadDemGridProgressive`; Nivo 0, bez internih zavisnosti).
- `js/horizon/mvt-peaks.js` (160 linija) — OpenFreeMap MVT template resolver i keširani učitavač vektorskih `mountain_peak` pločica (`G_MVT_CACHE_NAME`, `G_OFM_TPL_KEY`, `G_OFM_DEFAULT_TPL`, `gGetOpenFreeMapTileTemplate`, `gLoadMvtPeakTile`, `gFetchOpenFreeMapPeaks`; Nivo 0, bez internih zavisnosti).
- `js/horizon/targets.js` (198 linija) — Keš ćelija OSM vrhova (`G_OSM_CACHE_KEY`, `gLoadHorizOsmCache`), sakupljanje lokalnih markera/offline vrhova (`gCollectLocalHorizonTargets`) i globalni orkestrator sa Overpass/Wikidata/Wikipedia fallbackom (`gFetchHorizonOsmTargets`; Nivo 1, koristi samo `mvt-peaks.js`).
- `js/horizon/map-sync.js` (162 linije) — Sinhronizacija 2D vidnog konusa i pinova na karti, auto-framing i zum kontrole (`gHorizBindMapSyncHandlers`, `gHorizSyncMap`, `gHorizFrameMap`, `gHorizMapZoom`; Nivo 1, koristi samo `state.js`).
- `js/horizon/render-terrain.js` (198 linija) — Canvas pomoćnici (`gHzRoundRect`, `gHzTraceSmoothCurve`) i iscrtavanje 2.5D terena horizonta: nebo, 0° linija, dubinski slojevi reljefa, `visSpans` hillshade, grebeni i vanjska linija horizonta (`gHorizDrawTerrain`; Nivo 1, koristi samo `state.js`).
- `js/horizon/render.js` (271 linija) — Reprojekcija ciljeva (`gHorizReproject`), footer HUD (`gHorizUpdateFoot`), kompasna traka, 2.5D snap labela/dijamanata i glavni crtač horizonta (`gHorizBindRenderHandlers`, `gHorizDraw`; Nivo 2, koristi `state.js`, `dem.js`, `map-sync.js` i `render-terrain.js`).
- `js/horizon/drawer.js` (141 linija) — Bočni drawer liste i detalja vidljivih vrhova/planina i brze akcije cilja (`gHorizBindDrawerHandlers`, `gHorizCloseDrawer`, `gHorizToggleList`, `gHorizSetListTab`, `gHorizOpenDetail`, `gHorizPickFromList`, `gHorizRenderDrawer`, `gHorizAct`; Nivo 3, koristi `state.js` i `render.js`).
- `js/horizon/controls.js` (256 linija) — Kontrole kompasa i režima (`gHorizOnHeading`, `gHorizSetMode`, `gHorizToggleCompass`, `gHorizNudge`), Glove/D-pad navigacija (`gHorizGloveRenderFocus`, `gHorizGloveKey`) i vezivanje pointer/drag/tap/dblclick/resize/zoom gestova (`gHorizBindControlsHandlers`, `bindHorizonGestures`; Nivo 4, koristi `state.js`, `dem.js`, `map-sync.js`, `render.js` i `drawer.js`).
- `js/app-horizon.js` (216 linija) — Tanki ESM ulaz i lifecycle (`gOpenHorizon`, `gCloseHorizon`) 2.5D reljefnog horizonta (završeno svih 5 koraka modularizacije u `js/horizon/`; uvozi 9 modula iz `js/horizon/`, sinhrono povezuje handlere i gestove te izlaže javni `window.*` ugovor za `gHoriz*`, `gOpenHorizon`, `gCloseHorizon`, `gGetOpenFreeMapTileTemplate`, `G_DEM_CACHE_NAME` i `G_MVT_CACHE_NAME`).
- `js/terrain3d/gestures.js` (170 linija) — MapLibre lifecycle listeneri i PC/touch geste za 3D teren (`endMiddleDrag`, `bindMlLifecycle`, `bindGestures`; Nivo 0, bez internih zavisnosti).
- `js/app-terrain3d.js` (285 linija) — ESM kontroler nativnog 3D terena i neba u MapLibre GL JS (završen pilot prelazak na `<script type="module">`; uvozi `js/terrain3d/gestures.js` i izlaže `window.gTerrain3d*` / `window.__terrain3dState`).
- `js/app-boot.js` — Završna sekvenca pokretanja: registracija Service Workera, start GPS praćenja, HUD tajmer, tema i inicijalno prilagođavanje ekrana.

### `js/math/` (Čisti matematički moduli)
- `js/math/constants.js` — Zajedničke konstante aplikacije bez uvoza (profili ruta, labeli skretanja, brze kategorije, izvori Alpske Topo, teme, vremenski modeli).
- `js/math/geo.js` — Osnovna uglovna, geodetska, tile, Terrarium DEM, polyline6 i radijus geometrija bez vanjskih zavisnosti.
- `js/math/compass.js` — Kalibracija kompasa, orijentacija uređaja, položaj Sunca/Mjeseca/Sjevernjače, GPS watchdog, povratak na stazu i SOS tekst.
- `js/math/protractor.js` — Adaptivna SVG geometrija kartografskog uglomjera i linije smjera kompasa.
- `js/math/weather.js` — Agregacija 5-dnevnih vremenskih modela (ICON, ECMWF, ALADIN) i D-pad navigacija prognoze u rukavica režimu.
- `js/math/weather-search.js` — Formatiranje naziva mjesta i normalizacija rezultata pretrage lokacija za vremensku prognozu.
- `js/math/search-parse.js` — Parsiranje koordinata, planovi pretrage kategorija, referentna tačka, dedup ključ i provjera tipfelera.
- `js/math/search-rank.js` — Bodovanje i prostorna deduplikacija rezultata pretrage te detekcija promjene naselja u vožnji (`TravelPlace`).
- `js/math/route-core.js` — Profili ruta, ETA proračuni, mjerač trajanja snimanja, direktni offline segmenti, GPX izvoz, Valhalla zahtjevi, alternative i umetanje waypointa.
- `js/math/route-geometry.js` — Elevacijski profil, proračun nagiba i bojenje segmenata rute, screen-space snap na rutu/tačke i logika rerutinga.
- `js/math/roundabout.js` — Proračun ugla izlaza iz kružnog toka i SVG geometrija ikona kružnih tokova (bez vanjskih uvoza).
- `js/math/turns-parse.js` — Parseri skretanja za BRouter, OSRM i Valhallu te normalizacija voznih traka (`roundabout.js`, `constants.js`, `geo.js`).
- `js/math/turns-nav.js` — Fallback detekcija skretanja, spajanje segmenata, `getNextTurn`, odabir traka (lane guidance), zvučni signali i tekstovi cilja (`turns-parse.js`).
- `js/math/car-snap.js` — Početni pravac auto-navigacije, 2D/3D konfiguracija pogleda, padding kamere i heading-aware snap automobila na rutu (`constants.js`, `geo.js`).
- `js/math/car-motion.js` — 60 FPS interpolator kretanja vozila i kamere te adaptivni auto-zoom po brzini i blizini skretanja (`geo.js`).
- `js/math/mvt-peaks.js` — Zero-dependency MVT protobuf dekoder `mountain_peak` slojeva u WGS84 zapise vrhova (`decodeMvtMountainPeaks`, bez vanjskih uvoza).
- `js/math/mvt-decoder.js` — Opšti OpenMapTiles MVT protobuf dekoder (`decodeMvtVectorTile`) i ekstrakcija Alpska Topo detalja staza/puteva/POI tačaka (`extractAlpTopoDetailGeoJson`, koristi `constants.js`).
- `js/math/road-labels.js` — Formatiranje i dinamičko generisanje oznaka dužine dionica cesta i staza između raskrsnica (`formatSegmentDistanceLabel`, `buildRoadSegmentDistanceLabels`, koristi `constants.js` i `geo.js`).
- `js/math/offline-catalog.js` — Globalni katalog kontinenata, država, podregija i preseta Alpske Topo (`WORLD_OFFLINE_CONTINENTS`, `WORLD_OFFLINE_CATALOG`, `ALPTOPO_OFFLINE_PRESETS`, `WORLD_COUNTRY_REGIONS`, `detectCountryAtPoint`, `getCountryRegions`, `findAlpTopoItem`, `searchAlpTopoCatalog`; koristi `geo.js`).
- `js/math/offline-tiles.js` — Procjena i nabrajanje Web Mercator pločica sa haloom (`estimateTileCount`, `enumerateBboxTiles`, `enumerateBboxTilesWithHalo`), planiranje preuzimanja i sigurnog brisanja regija (`planCountryOfflineDownload`, `planAlpTopoCountryDownload`, `computeTopoRegionTileKeys`, `computeDeletableTopoTileKeys`) i okvir selekcije (`computeFrameSelectionBounds`; koristi `constants.js`, `geo.js`, `offline-catalog.js`).
- `js/math/offline-cache.js` — Kanonski Cache API ključevi, validacija payloada pločica, strategija učitavanja, otkazivi fetch pool, ekstrakcija font URL-ova iz CSS-a, adaptivni kontroler brzine i proračun ETA preuzimanja (`makeCanonicalTileCacheKey`, `parseCanonicalTileCacheKey`, `isValidCachedTilePayload`, `makeRenderedTileCacheKey`, `resolveTileLoadStrategy`, `createCancellableFetchPool`, `extractFontAssetUrlsFromCss`, `createAdaptiveDownloadController`, `formatEtaShort`, `calcDownloadRateAndEta`; koristi `constants.js`).
- `js/math/tile-fetch.js` — Osnovni primitivi otpornog preuzimanja pločica: `AbortError` provjere, odbijanje HTML odgovora, retry/backoff sa timeoutom, in-flight deduplikacija sa nezavisnim otkazivanjem i single-flight osvježavanje OpenFreeMap `/planet` template-a uz cooldown (`createAbortError`, `isAbortError`, `throwIfAborted`, `isHtmlPayload`, `isValidVectorTilePayload`, `isRetryableTileStatus`, `fetchWithRetryAndTimeout`, `createInFlightDeduper`, `createOfmTemplateResolver`; bez vanjskih uvoza).
- `js/math/tile-recovery.js` — Cache-First MVT i glyph orkestratori (`createMvtTileFetcher`, `createGlyphFetcher`) te defanzivni watchdog za oporavak `errored` vektorskih pločica (`createVectorTileRecoveryWatchdog`; koristi `tile-fetch.js`).
- `js/math/horizon-catalog.js` — Baze podataka balkanskih planina i vrhova za 2.5D reljefni horizont (`BALKAN_MOUNTAINS`, `BALKAN_PEAKS`; bez vanjskih uvoza).
- `js/math/horizon-profile.js` — Proračun 2.5D profila horizonta (`computeHorizonProfile`), elevacijski ugao sa zakrivljenošću Zemlje (`calcHorizonElevationAngle`), izglađivanje (`smoothHorizonBand`), HiDPI gustina uzorkovanja (`calcHorizonSamplingSpec`), kartografsko sjenčenje (`shadeHorizonTerrainPixel`), ekstrakcija grebena (`extractHorizonRidgeChains`), uzorkovanje ugla (`sampleHorizonRidgeAngle`) i LoS provjera vidljivosti (`checkHorizonVisibility`; koristi `geo.js`).
- `js/math/horizon-targets.js` — Optički zum horizonta (`calcHorizonZoomFov`, `stepHorizonZoom`) i projekcija vrhova i planina na horizont (`projectHorizonTargets`; koristi `constants.js`, `geo.js`, `horizon-catalog.js`, `horizon-profile.js`).
- `js/math/horizon-layout.js` — 1:1 raspon nagiba (`calcHorizonPitchRange`), doseg pogleda (`calcHorizonViewReachM`), raspored labela bez preklapanja (`layoutHorizonLabels`), formatiranje detalja cilja (`formatHorizonTargetDetails`) i lista vidljivih vrhova (`buildHorizonVisibleList`; koristi `geo.js`, `horizon-profile.js`).
- `js/math/alptopo-relief.js` — Hipsometrijske boje (`alpTopoHypsometricRgb`), raster relief sjenčenje (`computeAlpTopoReliefRgba`) i bikubična / B-spline DEM interpolacija (`sampleDemBicubic`, `sampleDemBSpline`; bez vanjskih uvoza).
- `js/math/alptopo-contours.js` — Marching Squares ekstrakcija DEM izohipsi (`extractDemContours`) i stilovi fontova/izohipsi po zumu i razmjeru (`getAlpTopoZoomStyle`, `getAlpTopoContourStyle`; koristi `geo.js`).
- `js/math/alptopo-classify.js` — Klasifikacija Alpska Topo POI-ja i cesta (`classifyAlpTopoPoi`, `classifyAlpTopoRoad`), sidrenje linijskih labela (`pickVisibleLineLabelAnchor`) i odabir vektorskih pločica u vidnom polju (`resolveViewportVectorSlots`; bez vanjskih uvoza).
- `js/math/alptopo-labels.js` — Filtriranje vrhova i naselja po razmjeru (`filterAlpTopoPeaksByScale`, `filterAlpTopoPlacesByScale`), prostorna deduplikacija (`dedupeViewportFeatures`) te sidra jezera (`computeLakeCenterLabel`, `computeFixedLakeAnchor`; bez vanjskih uvoza).
- `js/math/alptopo-style-palette.js` — QGIS kartografska paleta Alpske Topo (`ALPTOPO_QGIS_PALETTE`), konstante i generator URL-ova za SDF fontove (`ALPTOPO_GLYPHS_REMOTE_URL`, `ALPTOPO_GLYPH_FONTS`, `ALPTOPO_GLYPH_RANGES`, `enumerateAlpTopoGlyphUrls`) te zajednički MapLibre izrazi (`createAlpTopoStyleExpressions`; bez vanjskih uvoza).
- `js/math/alptopo-style-base.js` — Definicije MapLibre izvora (`buildAlpTopoStyleSources`) i osnovnih/terenskih slojeva: pozadina, rasterske i vektorske bazne karte, landcover, hillshade, izohipse, vode, objekti i granice (`buildBaseAndTerrainLayers`; koristi `constants.js`).
- `js/math/alptopo-style-roads.js` — Alpska Topo slojevi staza, šumskih puteva, lokalnih/regionalnih/magistralnih cesta i željeznica (`buildAlpTopoRoadLayers`; bez vanjskih uvoza).
- `js/math/alptopo-style-labels.js` — Alpska Topo simboli i tipografija (izohipse, dužine dionica, rijeke, jezera, POI ikonice, vrhovi po nivoima i naselja; `buildAlpTopoLabelLayers`, bez vanjskih uvoza).
- `js/math/alptopo-style.js` — Sklapanje kompletne GPU MapLibre GL JS stil specifikacije (`buildAlpTopoMapLibreStyle`) uključujući Waymarked overlay, interaktivne GeoJSON crteže i Radius slojeve (koristi `alptopo-style-palette.js`, `alptopo-style-base.js`, `alptopo-style-roads.js`, `alptopo-style-labels.js` i `terrain-3d.js`).
- `js/math/terrain-3d.js` — Logika 3D terena: provjera slobodnog režima (`isTerrain3dFreeMode`), klasifikacija dodirom sa dva prsta (`classifyTwoFingerGesture`), vertikalno naglašavanje (`calcTerrain3dExag`), WebGL kamere i projekcija (`calcTerrain3dCameraMatrices`, `projectWorldTo3dScreen`, `stepTerrain3dCamera`), dual-ring LOD plan (`calcTerrain3dLodPlan`), stilovi slojeva i neba (`getTerrain3dLayerStyle`, `getTerrain3dSkySpec`) te histereza nagiba i srednji klik (`resolvePitchTerrainAction`, `calcMiddleMousePitch`, `calcMiddleMouseCamera`; koristi `geo.js`).
- `js/math/ui-state.js` — Čiste mašine stanja korisničkog interfejsa: aktivni alat, akcije menija i kliznog menija, Screen Wake Lock, D-pad navigacija pretrage u rukavica režimu, Auto-OLED i upozorenje u pozadini, Touch Mode dugmad (`getTouchOkButtonState`, `getTouchActionButtonState`, `getTouchToolButtonState`), teme (`resolveAppTheme`, `nextAppTheme`), početni sloj/režim, pilula kompasa, Radius panel kontrole i prikaz zalaska/mraka (`buildTrailNavSunDisplay`; koristi `constants.js`).
- `js/math/map-viewport.js` — Geometrija rotiranog viewporta i krstića (`calcRotatedCrossPoint`, `resolveFrozenMenuPoint`, `computeRotatedViewportPixelBounds`), igla i poravnanje na sjever (`calcNorthNeedleDeg`, `computeNorthAlignState`), GPS follow kamera (`computeGpsFollowCameraAction`), z-index markera (`calcBridgeMarkerZIndex`) i 4-stanje pametnog GPS/Kompas dugmeta (`resolveSmartNavButtonState`, `computeSmartNavButtonAction`, `computeDragStartNavState`; koristi `geo.js`).

### `css/` (Stilovi i fontovi)
- `css/base.css` — Osnovni raspored, lokalni fontovi (`architects-daughter-*.woff2`), varijable i bazni stilovi karte, markera i kartica.
- `css/overlays.css` — Stilovi bočnih menija, panela, kalibracije kompasa, pretrage i plutajućih HUD elemenata.
- `css/features.css` — Stilovi specifičnih funkcija kao što su 5-dnevna vremenska prognoza, horizont i offline hub.
- `css/modern-ui.css` — Moderni ergonomski stilovi gornje statusne trake, donje dodirne trake i dugmadi za čitljivost na otvorenom.
- `css/theme-core.css` — Sistem od dvije teme (Alpski Dan i Noćni režim) sa centralnim CSS varijablama za interfejs.
- `css/theme-views.css` — Tematska prilagođavanja navigacionog banera, horizonta, prognoze i ostalih prikaza za dnevni i noćni režim.

## 2. Povezanost fajlova i redoslijed učitavanja

Aplikacija nema bundler (Webpack/Vite); `server.js` servira `index.html` kao glavni ulaz, a preglednik direktno učitava CSS i JS fajlove strogo definisanim redoslijedom kroz zajednički globalni opseg (`window`):

1. **CSS sloj (`<head>` u `index.html`)**: `maplibre-gl.css` → `base.css` → `overlays.css` → `features.css` → `modern-ui.css` → `theme-core.css` → `theme-views.css`.
2. **Temeljna logika i bibliotečki most (`<body>` u `index.html`)**:
   - `hike-math.js` (`type="module"`) je čist ESM barrel koji uvozi module iz `js/math/` (svih 39 modula, direktno ili preko `alptopo-style.js`: `constants.js`, `geo.js`, `compass.js`, `protractor.js`, `weather.js`, `weather-search.js`, `search-parse.js`, `search-rank.js`, `route-core.js`, `route-geometry.js`, `roundabout.js`, `turns-parse.js`, `turns-nav.js`, `car-snap.js`, `car-motion.js`, `mvt-peaks.js`, `mvt-decoder.js`, `road-labels.js`, `offline-catalog.js`, `offline-tiles.js`, `offline-cache.js`, `tile-fetch.js`, `tile-recovery.js`, `horizon-catalog.js`, `horizon-profile.js`, `horizon-targets.js`, `horizon-layout.js`, `alptopo-relief.js`, `alptopo-contours.js`, `alptopo-classify.js`, `alptopo-labels.js`, `alptopo-style-palette.js`, `alptopo-style-base.js`, `alptopo-style-roads.js`, `alptopo-style-labels.js`, `alptopo-style.js`, `terrain-3d.js`, `ui-state.js`, `map-viewport.js`) i izlaže globalni `window.HikeMath` (koriste ga svi naredni moduli i testovi).
   - ESM `<script type="module">` uvozi `js/maplibre-gl.mjs` i postavlja `window.maplibregl` (interno koristi `js/maplibre-gl-worker.mjs`).
   - `js/maplibre-contour.min.js` (`defer`) dodaje podršku za izohipse, a `js/maplibre-bridge.js` (`type="module"`, čist ESM barrel nad 11 modula u `js/bridge/`: `geometry.js`, `protocols.js`, `sprites.js`, `overlays.js`, `marker.js`, `detail-sync.js`, `map-layers.js`, `camera-base.js`, `camera-carnav.js`, `map-events.js`, `map-adapter.js`) povezuje MapLibre sa ostatkom aplikacije i izlaže `window.L` / `window.MapLibreBridge`.
3. **Aplikacioni moduli (strogi redoslijed u dokumentu — `defer` i `type="module"` dijele isti red izvršavanja):**
   `app-core.js` (`defer`) → `app-alptopo.js` (`defer`) → `app-search.js` (`defer`) → `app-offline.js` (`type="module"`, uvozi `js/offline/state.js`, `js/offline/storage.js`, `js/offline/pipeline.js` → `js/offline/fetch.js`, `js/offline/hub-ui.js` → `js/offline/hub-cards.js`) → `app-nav.js` (`defer`) → `app-ui.js` (`defer`) → `app-horizon.js` (`type="module"`, uvozi svih 9 modula u `js/horizon/`: `state.js`, `dem.js`, `mvt-peaks.js`, `targets.js`, `map-sync.js`, `render-terrain.js`, `render.js`, `drawer.js`, `controls.js`) → `app-terrain3d.js` (`type="module"`, uvozi `js/terrain3d/gestures.js`) → `app-boot.js` (`defer`).
4. **Pokretanje i offline sloj**: `app-boot.js` se izvršava posljednji, registruje `sw.js` (koji kešira navedene fajlove iz `PRECACHE` liste), pokreće GPS i aktivira odabranu temu i režim rada.

## 3. STROGO ZABRANJENO DIRATI

Sljedeći fajlovi su vanjske biblioteke i njihovi stilovi — **nikada ih ne treba ručno mijenjati, refaktorisati niti formatirati**:

- `js/maplibre-gl.mjs` — Bundled MapLibre GL JS (WebGL/GPU kartografski engine).
- `js/maplibre-gl-worker.mjs` — Web Worker skripta za pozadinsko parsiranje pločica u MapLibre GL JS.
- `js/leaflet.min.js` — Minificirana Leaflet biblioteka (zadržana radi kompatibilnosti).
- `js/maplibre-contour.min.js` — Biblioteka za generisanje izohipsi iz DEM podataka.
- `css/maplibre-gl.css` — Originalni stilovi MapLibre GL JS biblioteke.
- `css/leaflet.css` — Originalni stilovi Leaflet biblioteke.

## 4. Pravilo za buduće izmjene

Svaki put kada se neki veliki fajl podijeli na manje module, ukloni postojeći fajl ili doda novi fajl u projekat (u glavni folder, `js/` ili `css/`), **ovaj `ARCHITECTURE.md` fajl mora biti odmah ažuriran** kako bi spisak fajlova i redoslijed učitavanja uvijek odgovarali stvarnom stanju koda.
