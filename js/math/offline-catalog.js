// ViaPeak — Global offline map catalog, presets, country regions & search
import { haversineApproxM } from './geo.js';
import { getOfflineRegionEnName } from './offline-catalog-i18n.js';

/**
 * Global offline country & region catalog organized by continent (Bosnian display names).
 * Each entry provides exact bounding box [south, west, north, east], optimal offline vector
 * max zoom (`vecMaxZ`: z=12 includes roads, minor streets, forest tracks, trails, rivers,
 * villages, and all mountain peaks; vector overzooms crisply up to z=18), and DEM zoom for
 * offline 2.5D Panoramski Horizont.
 */
export const WORLD_OFFLINE_CONTINENTS = [
  { id: 'EU', name: 'Evropa' },
  { id: 'AS', name: 'Azija' },
  { id: 'NA', name: 'Sjeverna Amerika' },
  { id: 'SA', name: 'Južna Amerika' },
  { id: 'AF', name: 'Afrika' },
  { id: 'OC', name: 'Okeanija' }
];

export const WORLD_OFFLINE_CATALOG = [
  // Evropa (Balkan & region prvo, zatim sve evropske države)
  { id: 'BA', cont: 'EU', name: 'Bosna i Hercegovina', bbox: [42.55, 15.72, 45.28, 19.62], vecMaxZ: 12, demZ: 10, pts: [[44.20, 17.90], [43.86, 18.41], [44.77, 17.19], [43.34, 17.81], [44.81, 15.87], [44.54, 18.67]] },
  { id: 'HR', cont: 'EU', name: 'Hrvatska', bbox: [42.38, 13.49, 46.55, 19.45], vecMaxZ: 12, demZ: 10, pts: [[45.81, 15.98], [45.33, 14.44], [43.51, 16.44], [42.65, 18.09], [45.55, 18.69], [44.12, 15.23]] },
  { id: 'ME', cont: 'EU', name: 'Crna Gora', bbox: [41.85, 18.43, 43.56, 20.36], vecMaxZ: 12, demZ: 10, pts: [[42.44, 19.26], [43.15, 19.12], [42.42, 18.77]] },
  { id: 'RS', cont: 'EU', name: 'Srbija', bbox: [42.23, 18.83, 46.19, 23.01], vecMaxZ: 12, demZ: 10, pts: [[44.80, 20.46], [45.26, 19.84], [43.32, 21.90], [43.72, 19.70]] },
  { id: 'SI', cont: 'EU', name: 'Slovenija', bbox: [45.42, 13.38, 46.88, 16.61], vecMaxZ: 12, demZ: 10, pts: [[46.05, 14.51], [46.37, 13.84], [46.55, 15.65]] },
  { id: 'MK', cont: 'EU', name: 'Sjeverna Makedonija', bbox: [40.85, 20.45, 42.37, 23.04], vecMaxZ: 12, demZ: 10, pts: [[42.00, 21.43], [41.12, 20.80]] },
  { id: 'AL', cont: 'EU', name: 'Albanija', bbox: [39.64, 19.26, 42.66, 21.06], vecMaxZ: 12, demZ: 10, pts: [[41.33, 19.82], [42.40, 19.77], [40.47, 19.49]] },
  { id: 'XK', cont: 'EU', name: 'Kosovo', bbox: [41.85, 20.01, 43.27, 21.79], vecMaxZ: 12, demZ: 10, pts: [[42.66, 21.17], [42.21, 20.74]] },
  { id: 'AT', cont: 'EU', name: 'Austrija', bbox: [46.37, 9.53, 49.02, 17.16], vecMaxZ: 12, demZ: 10, pts: [[48.21, 16.37], [47.27, 11.40], [47.07, 15.44], [47.80, 13.04]] },
  { id: 'CH', cont: 'EU', name: 'Švicarska', bbox: [45.82, 5.96, 47.81, 10.49], vecMaxZ: 12, demZ: 10, pts: [[47.37, 8.54], [46.95, 7.45], [46.20, 6.15], [46.02, 7.75], [46.50, 9.84]] },
  { id: 'IT', cont: 'EU', name: 'Italija', bbox: [36.65, 6.62, 47.09, 18.52], vecMaxZ: 11, demZ: 10, pts: [[45.46, 9.19], [41.90, 12.50], [46.54, 12.14], [40.85, 14.27], [37.50, 15.08]] },
  { id: 'DE', cont: 'EU', name: 'Njemačka', bbox: [47.27, 5.87, 55.06, 15.04], vecMaxZ: 11, demZ: 10, pts: [[52.52, 13.40], [48.14, 11.58], [50.11, 8.68], [53.55, 9.99]] },
  { id: 'FR', cont: 'EU', name: 'Francuska', bbox: [42.33, -4.79, 51.09, 8.23], vecMaxZ: 11, demZ: 10, pts: [[48.86, 2.35], [45.92, 6.87], [45.76, 4.84], [43.30, 5.37], [43.60, 1.44]] },
  { id: 'ES', cont: 'EU', name: 'Španija', bbox: [36.00, -9.30, 43.79, 3.33], vecMaxZ: 11, demZ: 10, pts: [[40.42, -3.70], [41.39, 2.17], [37.18, -3.60]] },
  { id: 'PT', cont: 'EU', name: 'Portugal', bbox: [36.96, -9.50, 42.15, -6.19], vecMaxZ: 12, demZ: 10, pts: [[38.72, -9.14], [41.15, -8.61]] },
  { id: 'AD', cont: 'EU', name: 'Andora', bbox: [42.42, 1.41, 42.66, 1.79], vecMaxZ: 13, demZ: 10, pts: [[42.51, 1.52]] },
  { id: 'MC', cont: 'EU', name: 'Monako', bbox: [43.72, 7.40, 43.76, 7.45], vecMaxZ: 13, demZ: 10, pts: [[43.74, 7.42]] },
  { id: 'SM', cont: 'EU', name: 'San Marino', bbox: [43.89, 12.40, 43.99, 12.52], vecMaxZ: 13, demZ: 10, pts: [[43.94, 12.45]] },
  { id: 'VA', cont: 'EU', name: 'Vatikan', bbox: [41.898, 12.445, 41.908, 12.459], vecMaxZ: 13, demZ: 10, pts: [[41.903, 12.453]] },
  { id: 'LI', cont: 'EU', name: 'Lihtenštajn', bbox: [47.04, 9.47, 47.27, 9.64], vecMaxZ: 13, demZ: 10, pts: [[47.14, 9.52]] },
  { id: 'LU', cont: 'EU', name: 'Luksemburg', bbox: [49.44, 5.73, 50.18, 6.53], vecMaxZ: 12, demZ: 10, pts: [[49.61, 6.13]] },
  { id: 'BE', cont: 'EU', name: 'Belgija', bbox: [49.50, 2.55, 51.51, 6.41], vecMaxZ: 12, demZ: 10, pts: [[50.85, 4.35], [51.22, 4.40]] },
  { id: 'NL', cont: 'EU', name: 'Holandija', bbox: [50.75, 3.36, 53.51, 7.23], vecMaxZ: 12, demZ: 10, pts: [[52.37, 4.90], [51.92, 4.48]] },
  { id: 'GB', cont: 'EU', name: 'Velika Britanija', bbox: [49.90, -8.17, 58.67, 1.76], vecMaxZ: 11, demZ: 10, pts: [[51.51, -0.13], [55.95, -3.19], [53.48, -2.24]] },
  { id: 'IE', cont: 'EU', name: 'Irska', bbox: [51.42, -10.48, 55.38, -6.00], vecMaxZ: 12, demZ: 10, pts: [[53.35, -6.26], [51.90, -8.47]] },
  { id: 'DK', cont: 'EU', name: 'Danska', bbox: [54.56, 8.07, 57.75, 15.19], vecMaxZ: 12, demZ: 10, pts: [[55.68, 12.57], [56.16, 10.20]] },
  { id: 'NO', cont: 'EU', name: 'Norveška', bbox: [57.98, 4.65, 71.18, 31.17], vecMaxZ: 10, demZ: 10, pts: [[59.91, 10.75], [60.39, 5.32], [69.65, 18.96]] },
  { id: 'SE', cont: 'EU', name: 'Švedska', bbox: [55.34, 10.96, 69.06, 24.17], vecMaxZ: 10, demZ: 10, pts: [[59.33, 18.07], [57.71, 11.97], [65.58, 22.15]] },
  { id: 'FI', cont: 'EU', name: 'Finska', bbox: [59.81, 20.55, 70.09, 31.59], vecMaxZ: 10, demZ: 10, pts: [[60.17, 24.94], [65.01, 25.47]] },
  { id: 'IS', cont: 'EU', name: 'Island', bbox: [63.39, -24.53, 66.54, -13.50], vecMaxZ: 11, demZ: 10, pts: [[64.15, -21.94]] },
  { id: 'FO', cont: 'EU', name: 'Farska ostrva', bbox: [61.38, -7.69, 62.40, -6.25], vecMaxZ: 12, demZ: 10, pts: [[62.01, -6.77]] },
  { id: 'PL', cont: 'EU', name: 'Poljska', bbox: [49.00, 14.12, 54.84, 24.15], vecMaxZ: 11, demZ: 10, pts: [[52.23, 21.01], [50.06, 19.94], [54.35, 18.65]] },
  { id: 'CZ', cont: 'EU', name: 'Češka', bbox: [48.55, 12.09, 51.06, 18.86], vecMaxZ: 12, demZ: 10, pts: [[50.08, 14.44], [49.20, 16.61]] },
  { id: 'SK', cont: 'EU', name: 'Slovačka', bbox: [47.73, 16.83, 49.61, 22.57], vecMaxZ: 12, demZ: 10, pts: [[48.15, 17.11], [49.15, 20.22]] },
  { id: 'HU', cont: 'EU', name: 'Mađarska', bbox: [45.74, 16.11, 48.59, 22.90], vecMaxZ: 12, demZ: 10, pts: [[47.50, 19.04], [46.25, 20.15]] },
  { id: 'RO', cont: 'EU', name: 'Rumunija', bbox: [43.62, 20.26, 48.27, 29.72], vecMaxZ: 11, demZ: 10, pts: [[44.43, 26.10], [46.77, 23.59], [45.65, 25.60]] },
  { id: 'BG', cont: 'EU', name: 'Bugarska', bbox: [41.24, 22.36, 44.22, 28.61], vecMaxZ: 12, demZ: 10, pts: [[42.70, 23.32], [42.14, 24.75], [43.21, 27.91]] },
  { id: 'GR', cont: 'EU', name: 'Grčka', bbox: [34.80, 19.37, 41.75, 28.25], vecMaxZ: 11, demZ: 10, pts: [[37.98, 23.73], [40.64, 22.94], [40.08, 22.35]] },
  { id: 'CY', cont: 'EU', name: 'Kipar', bbox: [34.56, 32.25, 35.72, 34.62], vecMaxZ: 12, demZ: 10, pts: [[35.19, 33.38], [34.68, 33.04]] },
  { id: 'MT', cont: 'EU', name: 'Malta', bbox: [35.78, 14.16, 36.10, 14.60], vecMaxZ: 13, demZ: 10, pts: [[35.90, 14.51]] },
  { id: 'MD', cont: 'EU', name: 'Moldavija', bbox: [45.46, 26.62, 48.49, 30.16], vecMaxZ: 12, demZ: 10, pts: [[47.01, 28.86]] },
  { id: 'UA', cont: 'EU', name: 'Ukrajina', bbox: [44.39, 22.14, 52.38, 40.23], vecMaxZ: 10, demZ: 10, pts: [[50.45, 30.52], [49.84, 24.03], [46.48, 30.73]] },
  { id: 'BY', cont: 'EU', name: 'Bjelorusija', bbox: [51.26, 23.18, 56.17, 32.78], vecMaxZ: 11, demZ: 10, pts: [[53.90, 27.57], [52.09, 23.73]] },
  { id: 'EE', cont: 'EU', name: 'Estonija', bbox: [57.51, 21.76, 59.68, 28.21], vecMaxZ: 12, demZ: 10, pts: [[59.44, 24.75], [58.38, 26.72]] },
  { id: 'LV', cont: 'EU', name: 'Latvija', bbox: [55.67, 20.97, 58.09, 28.24], vecMaxZ: 12, demZ: 10, pts: [[56.95, 24.11]] },
  { id: 'LT', cont: 'EU', name: 'Litvanija', bbox: [53.90, 20.95, 56.45, 26.84], vecMaxZ: 12, demZ: 10, pts: [[54.69, 25.28], [54.90, 23.90]] },
  { id: 'TR', cont: 'EU', name: 'Turska', bbox: [35.81, 26.04, 42.11, 44.82], vecMaxZ: 10, demZ: 10, pts: [[41.01, 28.98], [39.93, 32.86], [36.90, 30.71]] },
  { id: 'RU-EU', cont: 'EU', name: 'Rusija — Evropski dio', bbox: [43.00, 28.00, 62.00, 48.00], vecMaxZ: 9, demZ: 9, pts: [[55.75, 37.62], [59.93, 30.33], [43.59, 39.72]] },

  // Azija
  { id: 'JP', cont: 'AS', name: 'Japan', bbox: [30.99, 129.50, 45.52, 145.82], vecMaxZ: 11, demZ: 10, pts: [[35.68, 139.69], [35.36, 138.73], [34.69, 135.50]] },
  { id: 'NP', cont: 'AS', name: 'Nepal (Himalaji)', bbox: [26.35, 80.06, 30.45, 88.20], vecMaxZ: 12, demZ: 10, pts: [[27.71, 85.32], [27.99, 86.93]] },
  { id: 'GE', cont: 'AS', name: 'Gruzija (Kavkaz)', bbox: [41.05, 40.01, 43.59, 46.72], vecMaxZ: 12, demZ: 10 },
  { id: 'AE', cont: 'AS', name: 'Ujedinjeni Arapski Emirati', bbox: [22.63, 51.58, 26.08, 56.38], vecMaxZ: 12, demZ: 10 },
  { id: 'JO', cont: 'AS', name: 'Jordan', bbox: [29.18, 34.96, 33.37, 39.30], vecMaxZ: 12, demZ: 10 },
  { id: 'KR', cont: 'AS', name: 'Južna Koreja', bbox: [33.19, 125.07, 38.61, 129.58], vecMaxZ: 11, demZ: 10 },
  { id: 'TH', cont: 'AS', name: 'Tajland', bbox: [5.61, 97.34, 20.46, 105.64], vecMaxZ: 10, demZ: 10 },
  { id: 'VN', cont: 'AS', name: 'Vijetnam', bbox: [8.56, 102.14, 23.39, 109.46], vecMaxZ: 10, demZ: 10 },
  { id: 'MY', cont: 'AS', name: 'Malezija', bbox: [0.85, 99.64, 7.36, 119.27], vecMaxZ: 10, demZ: 10 },
  { id: 'ID', cont: 'AS', name: 'Indonezija (Java / Bali)', bbox: [-8.90, 105.10, -5.85, 115.80], vecMaxZ: 11, demZ: 10 },
  { id: 'IN-N', cont: 'AS', name: 'Indija — Sjever (Himalaji)', bbox: [26.50, 73.50, 35.50, 81.50], vecMaxZ: 10, demZ: 10 },
  { id: 'CN-SW', cont: 'AS', name: 'Kina — Jugozapad (Tibet / Sečuan)', bbox: [24.00, 96.00, 34.00, 106.00], vecMaxZ: 10, demZ: 10 },
  { id: 'KZ', cont: 'AS', name: 'Kazahstan (Almati / Tjan Šan)', bbox: [41.80, 74.50, 45.20, 81.50], vecMaxZ: 11, demZ: 10 },

  // Sjeverna Amerika
  { id: 'US-W', cont: 'NA', name: 'SAD — Zapad (Stjenjak / Sierra)', bbox: [32.50, -124.50, 49.00, -104.00], vecMaxZ: 10, demZ: 10, pts: [[39.74, -104.99], [37.77, -122.42], [47.61, -122.33]] },
  { id: 'US-E', cont: 'NA', name: 'SAD — Istok (Apalači)', bbox: [30.00, -88.00, 47.40, -67.00], vecMaxZ: 10, demZ: 10, pts: [[40.71, -74.01], [35.60, -82.55]] },
  { id: 'CA-W', cont: 'NA', name: 'Kanada — Zapad (Banff / BC)', bbox: [48.30, -130.00, 56.50, -113.00], vecMaxZ: 10, demZ: 10 },
  { id: 'CA-E', cont: 'NA', name: 'Kanada — Istok (Ontario / Kvebek)', bbox: [42.00, -83.00, 49.50, -64.00], vecMaxZ: 10, demZ: 10 },
  { id: 'MX', cont: 'NA', name: 'Meksiko (Centralni vrhovi)', bbox: [16.50, -105.00, 23.00, -95.00], vecMaxZ: 10, demZ: 10 },
  { id: 'CR', cont: 'NA', name: 'Kostarika', bbox: [8.03, -85.95, 11.22, -82.55], vecMaxZ: 12, demZ: 10 },

  // Južna Amerika
  { id: 'AR', cont: 'SA', name: 'Argentina (Ande / Patagonija)', bbox: [-54.80, -73.50, -30.00, -62.00], vecMaxZ: 10, demZ: 10 },
  { id: 'CL', cont: 'SA', name: 'Čile (Ande)', bbox: [-54.50, -75.60, -18.00, -67.00], vecMaxZ: 10, demZ: 10 },
  { id: 'PE', cont: 'SA', name: 'Peru (Kusko / Huaraz)', bbox: [-17.50, -81.30, -4.00, -68.70], vecMaxZ: 10, demZ: 10 },
  { id: 'EC', cont: 'SA', name: 'Ekvador (Ande)', bbox: [-5.00, -81.08, 1.44, -75.19], vecMaxZ: 11, demZ: 10 },
  { id: 'CO', cont: 'SA', name: 'Kolumbija', bbox: [-2.00, -78.90, 12.46, -70.00], vecMaxZ: 10, demZ: 10 },
  { id: 'BR-SE', cont: 'SA', name: 'Brazil — Jugoistok (Rio / SP)', bbox: [-25.50, -50.00, -18.00, -40.00], vecMaxZ: 10, demZ: 10 },

  // Afrika
  { id: 'MA', cont: 'AF', name: 'Maroko (Atlas)', bbox: [28.00, -12.00, 35.92, -1.00], vecMaxZ: 10, demZ: 10 },
  { id: 'TZ', cont: 'AF', name: 'Tanzanija (Kilimandžaro)', bbox: [-11.75, 29.33, -0.99, 40.44], vecMaxZ: 10, demZ: 10, pts: [[-3.07, 37.35]] },
  { id: 'KE', cont: 'AF', name: 'Kenija', bbox: [-4.68, 33.91, 4.62, 41.90], vecMaxZ: 10, demZ: 10 },
  { id: 'ZA', cont: 'AF', name: 'Južna Afrika (Cape / Drakensberg)', bbox: [-34.84, 16.45, -22.13, 32.89], vecMaxZ: 10, demZ: 10 },
  { id: 'TN', cont: 'AF', name: 'Tunis', bbox: [30.24, 7.52, 37.54, 11.60], vecMaxZ: 11, demZ: 10 },
  { id: 'EG', cont: 'AF', name: 'Egipat (Sinaj / Nil)', bbox: [24.00, 29.00, 31.60, 35.00], vecMaxZ: 11, demZ: 10 },

  // Okeanija
  { id: 'NZ', cont: 'OC', name: 'Novi Zeland', bbox: [-47.29, 166.43, -34.39, 178.57], vecMaxZ: 10, demZ: 10 },
  { id: 'AU-SE', cont: 'OC', name: 'Australija — Jugoistok (Alpe / Tasmanija)', bbox: [-43.65, 140.50, -32.00, 153.60], vecMaxZ: 10, demZ: 10 },
  { id: 'AU-W', cont: 'OC', name: 'Australija — Jugozapad (Perth)', bbox: [-35.20, 114.00, -28.00, 122.00], vecMaxZ: 10, demZ: 10 }
];

export const ALPTOPO_OFFLINE_PRESETS = Object.freeze([
  Object.freeze({
    id: 'balanced',
    title: 'Brzo',
    label: 'Brzo: Vektor Z13 + DEM Z12',
    shortLabel: 'Brzo · Z13 + DEM Z12',
    hint: '4× manje pločica, idealno za brzo skidanje na terenu',
    vecMinZ: 6,
    vecMaxZ: 13,
    demMinZ: 7,
    demMaxZ: 12
  }),
  Object.freeze({
    id: 'full',
    title: 'Detaljno',
    label: 'Detaljno: Vektor Z14 + DEM Z12',
    shortLabel: 'Detaljno · Z14 + DEM Z12',
    hint: 'Maksimalni detalji sa oštrim overzoomom do Z18',
    vecMinZ: 6,
    vecMaxZ: 14,
    demMinZ: 7,
    demMaxZ: 12
  }),
  Object.freeze({
    id: 'compact',
    title: 'Kompakt',
    label: 'Kompakt: Vektor Z12 + DEM Z11',
    shortLabel: 'Z12 + DEM Z11',
    hint: 'Minimalna potrošnja prostora',
    vecMinZ: 6,
    vecMaxZ: 12,
    demMinZ: 7,
    demMaxZ: 11
  })
]);

/**
 * Sub-country hiking regions for Alpska Topo offline downloads so users can download
 * compact mountain/regional packs (~150–350 MB) instead of an entire country (> 1 GB).
 * Each region uses exact [south, west, north, east] bounding boxes with light border overlap.
 */
export const WORLD_COUNTRY_REGIONS = Object.freeze({
  BA: Object.freeze([
    Object.freeze({ id: 'BA-CEN', parentId: 'BA', cont: 'EU', name: 'Centralna Bosna', desc: 'Sarajevo, Zenica, Travnik, Bjelašnica, Vlašić, Vranica, Treskavica', bbox: [43.55, 17.25, 44.52, 18.65] }),
    Object.freeze({ id: 'BA-HER', parentId: 'BA', cont: 'EU', name: 'Hercegovina', desc: 'Mostar, Konjic, Prenj, Čvrsnica, Velež, Trebinje, Neum', bbox: [42.55, 17.05, 43.75, 18.75] }),
    Object.freeze({ id: 'BA-KRA', parentId: 'BA', cont: 'EU', name: 'Krajina', desc: 'Banja Luka, Bihać, Una, Kozara, Klekovača, Šator, Dinara', bbox: [43.70, 15.72, 45.28, 17.65] }),
    Object.freeze({ id: 'BA-SIB', parentId: 'BA', cont: 'EU', name: 'Sjeveroistočna Bosna', desc: 'Tuzla, Brčko, Bijeljina, Doboj, Majevica, Konjuh, Ozren', bbox: [44.15, 17.85, 45.12, 19.38] }),
    Object.freeze({ id: 'BA-IST', parentId: 'BA', cont: 'EU', name: 'Istočna Bosna / Podrinje', desc: 'Foča, Goražde, Višegrad, Srebrenica, Maglić, Zelengora, Jahorina', bbox: [43.18, 18.35, 44.62, 19.62] })
  ]),
  HR: Object.freeze([
    Object.freeze({ id: 'HR-CEN', parentId: 'HR', cont: 'EU', name: 'Središnja Hrvatska i Zagreb', desc: 'Medvednica, Žumberak, Samoborsko gorje, Karlovac', bbox: [44.95, 15.05, 46.55, 17.15] }),
    Object.freeze({ id: 'HR-IST', parentId: 'HR', cont: 'EU', name: 'Istra, Kvarner i Gorski kotar', desc: 'Učka, Risnjak, Sjeverni Velebit, Rijeka, Pula', bbox: [44.65, 13.49, 45.68, 15.45] }),
    Object.freeze({ id: 'HR-DAL', parentId: 'HR', cont: 'EU', name: 'Dalmacija, Velebit i Dinara', desc: 'Paklenica, Biokovo, Mosor, Split, Zadar, Dubrovnik', bbox: [42.38, 14.70, 44.75, 18.55] }),
    Object.freeze({ id: 'HR-SLA', parentId: 'HR', cont: 'EU', name: 'Slavonija i Baranja', desc: 'Papuk, Psunj, Krndija, Osijek, Slavonski Brod', bbox: [44.82, 16.95, 46.05, 19.45] })
  ]),
  ME: Object.freeze([
    Object.freeze({ id: 'ME-SJV', parentId: 'ME', cont: 'EU', name: 'Sjeverna Crna Gora', desc: 'Durmitor, Bjelasica, Komovi, Prokletije, Žabljak', bbox: [42.52, 18.65, 43.56, 20.36] }),
    Object.freeze({ id: 'ME-JUG', parentId: 'ME', cont: 'EU', name: 'Primorje, Lovćen i Podgorica', desc: 'Boka Kotorska, Orjen, Lovćen, Rumija, Skadarsko jezero', bbox: [41.85, 18.43, 42.65, 19.55] })
  ]),
  RS: Object.freeze([
    Object.freeze({ id: 'RS-VOJ', parentId: 'RS', cont: 'EU', name: 'Vojvodina i Fruška gora', desc: 'Novi Sad, Subotica, Fruška gora, Vršačke planine', bbox: [44.62, 18.83, 46.19, 21.55] }),
    Object.freeze({ id: 'RS-ZAP', parentId: 'RS', cont: 'EU', name: 'Zapadna Srbija i Šumadija', desc: 'Beograd, Tara, Zlatibor, Golija, Kopaonik, Valjevske planine', bbox: [42.85, 19.15, 44.82, 21.35] }),
    Object.freeze({ id: 'RS-IST', parentId: 'RS', cont: 'EU', name: 'Istočna i Južna Srbija', desc: 'Niš, Stara planina, Rtanj, Suva planina, Đerdap, Besna Kobila', bbox: [42.23, 21.15, 44.75, 23.01] })
  ]),
  SI: Object.freeze([
    Object.freeze({ id: 'SI-ZAP', parentId: 'SI', cont: 'EU', name: 'Zapadna Slovenija (Julijske Alpe)', desc: 'Triglav, Bohinj, Bled, Soča, Ljubljana, Kras', bbox: [45.42, 13.38, 46.56, 14.95] }),
    Object.freeze({ id: 'SI-IST', parentId: 'SI', cont: 'EU', name: 'Istočna Slovenija (Kamniške i Pohorje)', desc: 'Kamniško-Savinjske Alpe, Pohorje, Maribor, Celje', bbox: [45.55, 14.80, 46.88, 16.61] })
  ]),
  AT: Object.freeze([
    Object.freeze({ id: 'AT-ZAP', parentId: 'AT', cont: 'EU', name: 'Tirol i Vorarlberg', desc: 'Innsbruck, Zillertal, Ötztal, Arlberg', bbox: [46.65, 9.53, 47.76, 12.97] }),
    Object.freeze({ id: 'AT-CEN', parentId: 'AT', cont: 'EU', name: 'Salzburg i Koruška', desc: 'Grossglockner, Hohe Tauern, Dachstein, Villach', bbox: [46.37, 12.10, 48.05, 15.10] }),
    Object.freeze({ id: 'AT-IST', parentId: 'AT', cont: 'EU', name: 'Beč, Štajerska i Donja Austrija', desc: 'Graz, Gesäuse, Hochschwab, Schneeberg, Beč', bbox: [46.60, 14.50, 49.02, 17.16] })
  ])
});

/**
 * Offline GPS country detector: matches `(lat, lng)` against `WORLD_OFFLINE_CATALOG`
 * using bounding boxes and nearest representative city/anchor tie-breaking for concave
 * borders (such as Croatia wrapping around Bosnia and Herzegovina).
 */
export function detectCountryAtPoint(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const inside = [];
  for (let i = 0; i < WORLD_OFFLINE_CATALOG.length; i++) {
    const c = WORLD_OFFLINE_CATALOG[i];
    const [s, w, n, e] = c.bbox;
    if (lat >= s && lat <= n && lng >= w && lng <= e) {
      const area = Math.max(0.01, (n - s) * (e - w));
      let minAnchorKm = Infinity;
      if (Array.isArray(c.pts) && c.pts.length) {
        for (let j = 0; j < c.pts.length; j++) {
          const dKm = haversineApproxM(lat, lng, c.pts[j][0], c.pts[j][1]) / 1000;
          if (dKm < minAnchorKm) minAnchorKm = dKm;
        }
      } else {
        minAnchorKm = haversineApproxM(lat, lng, (s + n) / 2, (w + e) / 2) / 1000;
      }
      inside.push({ c, area, minAnchorKm });
    }
  }
  if (inside.length === 1) return inside[0].c;
  if (inside.length > 1) {
    // Nearest representative anchor wins cleanly on overlapping borders (e.g. Split->HR, Zenica->BA, Chamonix->FR)
    inside.sort((a, b) => {
      const scoreA = a.minAnchorKm + Math.sqrt(a.area) * 4.5;
      const scoreB = b.minAnchorKm + Math.sqrt(b.area) * 4.5;
      return scoreA - scoreB;
    });
    return inside[0].c;
  }
  // Outside all bboxes (coastal waters / border): pick nearest within 180 km
  let best = null, bestD = 180000;
  for (let i = 0; i < WORLD_OFFLINE_CATALOG.length; i++) {
    const c = WORLD_OFFLINE_CATALOG[i];
    const [s, w, n, e] = c.bbox;
    const clat = Math.max(s, Math.min(n, lat));
    const clng = Math.max(w, Math.min(e, lng));
    const d = haversineApproxM(lat, lng, clat, clng);
    if (d < bestD) { bestD = d; best = c; }
  }
  return best;
}

export function getCountryRegions(countryId) {
  if (!countryId) return [];
  const list = WORLD_COUNTRY_REGIONS[String(countryId)];
  return Array.isArray(list) ? list : [];
}

export function findAlpTopoItem(itemId) {
  if (!itemId) return null;
  const id = String(itemId);
  const country = WORLD_OFFLINE_CATALOG.find(c => c.id === id);
  if (country) return country;
  const keys = Object.keys(WORLD_COUNTRY_REGIONS);
  for (let i = 0; i < keys.length; i++) {
    const regs = WORLD_COUNTRY_REGIONS[keys[i]];
    for (let j = 0; j < regs.length; j++) {
      if (regs[j].id === id) return regs[j];
    }
  }
  return null;
}

export function searchAlpTopoCatalog(query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const out = [];
  for (let i = 0; i < WORLD_OFFLINE_CATALOG.length; i++) {
    const c = WORLD_OFFLINE_CATALOG[i];
    const en = getOfflineRegionEnName(c.id).toLowerCase();
    if (c.name.toLowerCase().includes(q) || (en && en.includes(q)) || c.id.toLowerCase() === q) {
      out.push(c);
    }
  }
  const keys = Object.keys(WORLD_COUNTRY_REGIONS);
  for (let i = 0; i < keys.length; i++) {
    const regs = WORLD_COUNTRY_REGIONS[keys[i]];
    for (let j = 0; j < regs.length; j++) {
      const r = regs[j];
      const en = getOfflineRegionEnName(r.id).toLowerCase();
      if (
        r.name.toLowerCase().includes(q) ||
        (en && en.includes(q)) ||
        (r.desc && r.desc.toLowerCase().includes(q)) ||
        r.id.toLowerCase() === q
      ) {
        out.push(r);
      }
    }
  }
  return out;
}
