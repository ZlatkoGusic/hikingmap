# ViaPeak — Arhitektura projekta

ViaPeak je offline-first planinarska i GPS navigaciona web/PWA aplikacija (zero-bundler arhitektura, spremna za web i Capacitor mobilne pakete).

## 1. Pregled glavnih fajlova

### Glavni folder
- `index.html` — Glavni HTML ulaz aplikacije koji definiše strukturu ekrana, HUD elemenata, menija i redoslijed učitavanja stilova i skripti.
- `server.js` — Express server koji servira statičke fajlove aplikacije (`index.html`, `css/`, `js/`, `icons/`, `sw.js`, `hike-math.js`) na portu 3000.
- `sw.js` — Service Worker zadužen za PWA keširanje aplikacije i trajno offline čuvanje vektorskih (MVT), DEM i font fajlova.
- `hike-math.js` — Glavni ESM barrel ulaz za čistu logiku bez DOM ovisnosti; uvozi module iz `js/math/`, izlaže `globalThis.HikeMath` i re-exportuje sve funkcije.
- `manifest.json` — PWA manifest sa nazivom, temom i ikonicama za instalaciju aplikacije na uređaj.
- `package.json` — Konfiguracija npm projekta, zavisnosti (`express`, `maplibre-gl`, `maplibre-contour`) i skripte za pokretanje i testove.
- `capacitor.config.json` — Konfiguracija za pakovanje aplikacije u nativni Android/iOS build putem Capacitora.
- `scripts/prepare-mobile.mjs` — Skripta koja kopira produkcijske web fajlove u `./www` folder za `npx cap sync`.
- `hike-math.test.mjs` — Automatski Node.js unit testovi za logiku i proračune u `hike-math.js`.
- `server.test.mjs` — Automatski HTTP testovi za provjeru ruta i zaglavlja u `server.js`.
- `metadata.json` — Metapodaci aplikacije (naziv, opis i potrebne dozvole poput geolokacije).
- `README.md` / `MOBILE_BUILD.md` — Osnovna dokumentacija projekta i uputstvo za izradu mobilnih verzija.

### `js/` (Aplikacioni moduli)
- `js/maplibre-bridge.js` — WebGL/GPU most nad MapLibre GL JS koji izlaže kompatibilan API karte, markera, slojeva i cache-first offline protokola.
- `js/app-core.js` — Jezgro aplikacije: inicijalizacija karte, IndexedDB skladište, GPS praćenje, osnovni geo alati i SVG ikonice.
- `js/app-alptopo.js` — Podrška za podrazumijevani Alpska Topo WebGL sloj i čišćenje zastarjelog CPU keša pločica.
- `js/app-search.js` — Pretraga mjesta i koordinata, lokalni indeks, uvoz/izvoz GPX ruta, backup podataka i snimanje traga.
- `js/app-offline.js` — Offline Mape Hub za preuzimanje Alpska Topo karata po državama, regijama i ručnom Topo okviru.
- `js/app-nav.js` — Kompas sa WMM-2025 deklinacijom, planer ruta, turn-by-turn navigacija, markeri, razmjer, zalazak sunca i SOS.
- `js/app-ui.js` — Kontroler dodirnog i rukavica (glove) režima, glavnog menija, 5-dnevne vremenske prognoze i PWA/nativnog mosta.
- `js/app-horizon.js` — 2.5D reljefni horizont (panorama) sa dual-res Terrarium DEM podacima, optičkim zumom i bazom vrhova.
- `js/app-terrain3d.js` — Upravljanje nativnim 3D terenom i nebom u MapLibre GL JS putem gesti (nagib sa dva prsta ili srednjim klikom).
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
   - `hike-math.js` (`type="module"`) uvozi module iz `js/math/` (`constants.js`, `geo.js`, `compass.js`, `protractor.js`, `weather.js`, `weather-search.js`, `search-parse.js`, `search-rank.js`, `route-core.js`, `route-geometry.js`, `roundabout.js`, `turns-parse.js`, `turns-nav.js`, `car-snap.js`, `car-motion.js`, `mvt-peaks.js`, `mvt-decoder.js`, `road-labels.js`) i izlaže globalni `window.HikeMath` (koriste ga svi naredni moduli i testovi).
   - ESM `<script type="module">` uvozi `js/maplibre-gl.mjs` i postavlja `window.maplibregl` (interno koristi `js/maplibre-gl-worker.mjs`).
   - `js/maplibre-contour.min.js` (`defer`) dodaje podršku za izohipse, a `js/maplibre-bridge.js` (`defer`) povezuje MapLibre sa ostatkom aplikacije.
3. **Aplikacioni moduli (`defer`, strogi redoslijed)**:
   `app-core.js` → `app-alptopo.js` → `app-search.js` → `app-offline.js` → `app-nav.js` → `app-ui.js` → `app-horizon.js` → `app-terrain3d.js` → `app-boot.js`.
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
