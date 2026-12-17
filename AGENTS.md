# ViaPeak — Inženjerski i QA protokol (obavezno za svaki zadatak)

## 1. Zabrana nagađanja (Read-Before-Plan) i kritička provjera zahtjeva
Prije bilo kakvog plana ili izmjene koda OBAVEZNO pročitaj stvarne fajlove sa diska i napravi grep (`--exclude-dir=.git --exclude-dir=node_modules`) za sve pozivaoce i testove.
- NIKAD ne nagađaj potpise funkcija, povratne tipove, `window.*` globale, `maxzoom` vrijednosti, dostupne fontove ili postojeće asertacije u testovima.
- **Kritička provjera zahtjeva (nikad slijepo izvršavanje):** Ako u korisničkom zahtjevu uočiš tehnički, arhitekturni, kartografski, performansni ili UX propust (npr. nepodržan MapLibre izraz, kršenje iOS/Safari kompatibilnosti, drift stanja ili regresija offline keša), NE izvršavaj ga slijepo — zaustavi se, navedi konkretan rizik sa dokazom iz stvarnog koda i predloži bolje rješenje (ili ga primijeni uz jasan dokaz ako ne mijenja javne ugovore na rizičan način).
- Ako zadatak traži novu funkcionalnost ili veću izmjenu, prvo uradi kratku **Read-only analizu** i zaustavi se za odobrenje plana.

## 2. Obavezna samokritika plana (PRIJE pisanja koda)
Prije prve izmjene na disku kritički provjeri sopstveni plan kroz ovih 6 tačaka i riješi svaku rupu unaprijed:
1. **Ciklusi (DAG):** Hoće li novi import stvoriti kružnu zavisnost? Ako hoće, koristi dependency injection (proslijedi funkciju kao parametar).
2. **Konflikti slojeva i stanja:** Da li neki postojeći sloj iznad (`opacity`, `minzoom`, `filter`), keš (`sw.js`, LRU) ili UI režim (`Touch` vs `Glove`) guši, prefarbava ili lomi novu izmjenu?
3. **Rubni slučajevi i memorija:** Provjeri ivice pločica (tile seams), `NaN`/`undefined`, nedeterministički `Date.now()` u testovima, oslobađanje GPU/memorijskih resursa (`bitmap.close()` u `finally`), te iOS/Safari kompatibilnost (`OffscreenCanvas` sa fallbackom na `HTMLCanvasElement`).
4. **Offline i mreža:** Ne uvodi dodatne vanjske mrežne zahtjeve bez odobrenja; sve `maxzoom` vrijednosti i fontovi moraju biti 100% usklađeni sa offline kešom (`hike-dem-v1`, `hike-fonts-v1`, `sw.js`).
5. **Granica od 350 linija i Split-before-touch pravilo (`>= 310`):** Provjeri `wc -l` svih fajlova koje planiraš dirati. Svaki fajl koji već ima `>= 310` linija (ili bi izmjenom prešao `310`) MORA se unaprijed podijeliti u čist podmodul **prije** dodavanja nove logike (*Split-before-touch*).
6. **Opseg zadatka:** Ne refaktoriši i ne mijenjaj fajlove izvan eksplicitnog opsega trenutnog koraka.

## 3. Trajna ViaPeak arhitekturna pravila
- **Globalna veličina modula (`<= 350` linija, automatski zaključano u `hygiene.test.mjs`):** **SVI** ne-vendor runtime fajlovi (`js/**/*.js` uključujući ulaze poput `js/app-ui.js`, `css/**/*.css`, `scripts/*.mjs`, te root runtime fajlovi `sw.js`, `hike-math.js`, `index.html`, `server.js`) moraju ostati strogo `<= 350` linija (`wc -l`, `over350 === 0`). Za postojeće fajlove sa `>= 310` linija važi **Split-before-touch** pravilo.
- **Čistoća `js/math/`:** `0` ciklusa, `0` top-level `await`, `0` `window.`/`document.`/`localStorage`/`indexedDB`/`fetch(` referenci, `0` duplih izvoza (`export *` bez konflikata u `hike-math.js`), `0` neiskorištenih uvoza (automatski provjereno u `hygiene.test.mjs`).
- **Vendor fajlovi (strogo READ-ONLY, jedini izuzeci od `<= 350`):**
  - Aktivni vendor fajlovi (OBAVEZNI u `sw.js` `PRECACHE`): `js/maplibre-gl.mjs`, `js/maplibre-gl-worker.mjs`, `js/maplibre-contour.min.js`, `css/maplibre-gl.css`.
  - Neiskorišteni legacy vendor fajlovi (izuzeti iz `<= 350` i iz `PRECACHE`): `css/leaflet.css`, `js/leaflet.min.js`.
- **Goli `defer` globali:** `gAtClearPersistentRenderedCache`, `gIsFs`, `gCanFs`, `gToggleFs`, `gRefit` moraju ostati dostupni kao goli identifikatori (bez `window.*`) i u `dev` i u `prod (dist/)`.
- **Infrastrukturna sinhronizacija:** Svaki novi JS/CSS modul odmah dodaj u `sw.js` `PRECACHE` (bez `./js/` ili `./css/` prefiksa), `package.json` (`build` i `lint` `node --check` za JS), `server.test.mjs` i `ARCHITECTURE.md`. Verziju `const C` u `sw.js` diži samo kada je to eksplicitno traženo (na kraju cjeline). Automatske brave za `<= 350`, `sw.js` `PRECACHE`, `js/math/*` čistoću, `0` ESM ciklusa i `0` nativnih dijaloga izvršavaju se u `hygiene.test.mjs` kroz `npm test`.

## 4. Dokaz umjesto tvrdnje (Obavezna QA verifikacija)
Zadatak NIJE gotov dok ne pokreneš i ne prikažeš stvarne izlaze za sve sljedeće provjere:
1. **Statički audit:** `wc -l` svih diranih/novih fajlova (`<= 350`), provjera ciklusa (`0`), `0` neiskorištenih uvoza i `0` duplih izvoza.
2. **Build i testovi:** `npm run lint`, `npm run build`, `npm run build:prod` i `npm test` (uključujući `hygiene.test.mjs`) — 100% prolaz.
3. **Playwright Chromium (`dev` i `prod / dist/`, sve u `try / finally` uz gašenje servera i browsera):**
   - `0` `console.error`, `0` `pageerror`, `0` failed same-origin zahtjeva.
   - Provjera svih 5 golih `defer` globala i `window.HikeMath` ugovora.
   - **Stvarna runtime `before -> after` asertacija** za novu/izmijenjenu funkcionalnost (nikad samo `typeof` provjera).
4. **Performanse (za CPU/render kod):** Izmjeri baseline u Node-u prije i poslije (`ms/tile`) i potvrdi da nema degradacije.
5. **Čistoća:** Privremeni fajlovi (`/tmp/...`, `www/`) obavezno se brišu u `finally` bloku.

Nakon završetka koraka podnesi kratak, činjeničan QA izvještaj sa stvarnim brojevima i **STANI** dok korisnik ne odobri sljedeći korak.
