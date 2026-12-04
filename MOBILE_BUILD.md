# Hiking mapa — Web (GitHub Pages), Google Play & Apple App Store

Aplikacija je čista, modularna Web / PWA aplikacija bez build koraka — radi direktno na GitHub Pages-u, a u potpunosti je pripremljena za kasniju konverziju u **Android (Google Play)** i **iOS (Apple App Store)** aplikaciju pomoću **Capacitora**.

---

## 1. Objava kao Web App / PWA (GitHub Pages)
Dovoljno je uploadovati sljedeće fajlove i foldere na GitHub repozitorij (GitHub Pages radi odmah):
- `index.html`
- `manifest.json`
- `sw.js`
- `hike-math.js`
- `css/` (`leaflet.css`, `base.css`, `overlays.css`, `features.css`, `modern-ui.css`, `theme-core.css`, `theme-views.css`, `architects-daughter-latin.woff2`, `architects-daughter-latin-ext.woff2`)
- `js/` (`leaflet.min.js`, `app-core.js`, `app-alptopo.js`, `app-search.js`, `app-offline.js`, `app-nav.js`, `app-ui.js`, `app-horizon.js`, `app-boot.js`)
- `icons/` (`icon.svg`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`)

Korisnici mogu odmah instalirati aplikaciju na telefon putem opcije **📲 Instaliraj aplikaciju** u glavnom meniju (Android/Chrome direktno, iOS Safari preko *Dijeli → Dodaj na početni ekran*).

---

## 2. Konverzija za Google Play (Android `.aab`) i Apple App Store (iOS `.ipa`)

Kada odlučiš objaviti aplikaciju u store-ovima, pokreni na svom računaru (Node.js 18+):

```bash
# 1. Pripremi čisti www/ paket (kopira samo web fajlove bez servera i testova)
npm run mobile:prepare

# 2. Instaliraj Capacitor CLI i platforme (jednokratno)
npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor/ios

# 3. Kreiraj nativne projekte (jednokratno)
npx cap add android
npx cap add ios

# 4. Nakon svake buduće izmjene web koda, osvježi Android/iOS projekte:
npm run mobile:prepare && npx cap sync
```

### Google Play (Android)
1. Otvori Android projekat: `npx cap open android` (Android Studio).
2. Provjeri dozvole u `android/app/src/main/AndroidManifest.xml`:
   - `ACCESS_FINE_LOCATION` i `ACCESS_COARSE_LOCATION` (GPS navigacija)
   - `INTERNET` i `WAKE_LOCK` (preuzimanje mapa i aktivni ekran)
3. **Build → Generate Signed Bundle / APK → Android App Bundle (`.aab`)** i uploaduj na Google Play Console.
*(Brza alternativa za Google Play bez Android Studija: unesi svoj GitHub Pages URL na [pwabuilder.com](https://www.pwabuilder.com) — `manifest.json` i PNG ikonice su već 100% usklađene za TWA `.aab` paket.)*

### Apple App Store (iOS)
1. Na Mac računaru (ili preko GitHub Actions macOS runnera) otvori iOS projekat: `npx cap open ios` (Xcode).
2. U `ios/App/App/Info.plist` dodaj opis GPS dozvole (obavezno za App Store review):
   - `NSLocationWhenInUseUsageDescription`: `"Hiking mapa koristi vašu GPS lokaciju za prikaz položaja na karti, snimanje planinarskih ruta i 2.5D horizont."`
   - `NSMotionUsageDescription`: `"Hiking mapa koristi kompas za orijentaciju karte i prikaz vrhova na horizontu."`
3. U Xcode-u odaberi svoj Apple Developer Team → **Product → Archive → Distribute App → App Store Connect**.
