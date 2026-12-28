// ViaPeak — Shared pure math & domain constants (Layer 0, zero imports)

export const ROUTE_PROFILES = [
  { id: 'trail', label: 'Planinarska staza', short: 'Staza', icon: '🥾' },
  { id: 'foot', label: 'Pješke (putevi)', short: 'Pješke', icon: '🚶' },
  { id: 'car', label: 'Auto (ceste)', short: 'Auto', icon: '🚗' }
];

export const TURN_LABELS = {
  straight: 'Pravo',
  'slight-left': 'Blago lijevo',
  left: 'Skreni lijevo',
  'sharp-left': 'Oštro lijevo',
  'slight-right': 'Blago desno',
  right: 'Skreni desno',
  'sharp-right': 'Oštro desno',
  'keep-left': 'Drži lijevo',
  'keep-right': 'Drži desno',
  uturn: 'Polukružno',
  roundabout: 'Kružni tok',
  finish: 'Cilj'
};

export const TURN_LABELS_EN = {
  straight: 'Straight',
  'slight-left': 'Slight left',
  left: 'Turn left',
  'sharp-left': 'Sharp left',
  'slight-right': 'Slight right',
  right: 'Turn right',
  'sharp-right': 'Sharp right',
  'keep-left': 'Keep left',
  'keep-right': 'Keep right',
  uturn: 'U-turn',
  roundabout: 'Roundabout',
  finish: 'Destination'
};

/**
 * Logical quick-search categories for hybrid hiking + car GPS navigation.
 * Ordered in 4 semantic groups (Planina/Priroda -> Auto/Putovanje -> Zdravlje -> Moje tačke)
 * with 15 entries (exact 5x3 grid for symmetrical Glove Mode D-pad navigation).
 */
export const SEARCH_QUICK_CATS = Object.freeze([
  { term: 'vrh', icon: '🏔', label: 'Vrhovi', grp: 'hike' },
  { term: 'planinarski dom', icon: '🏠', label: 'Pl. dom', grp: 'hike' },
  { term: 'izvor', icon: '💧', label: 'Izvori', grp: 'hike' },
  { term: 'jezero', icon: '🏞', label: 'Jezera', grp: 'hike' },
  { term: 'vodopad', icon: '💦', label: 'Vodopadi', grp: 'hike' },
  { term: 'vidikovac', icon: '👁', label: 'Vidikovci', grp: 'hike' },
  { term: 'kamp', icon: '⛺', label: 'Kampovi', grp: 'hike' },
  { term: 'parking', icon: '🅿', label: 'Parking', grp: 'road' },
  { term: 'benzinska', icon: '⛽', label: 'Benzinska', grp: 'road' },
  { term: 'restoran', icon: '🍽', label: 'Restorani', grp: 'road' },
  { term: 'smjestaj', icon: '🛏', label: 'Smještaj', grp: 'road' },
  { term: 'market', icon: '🛒', label: 'Market', grp: 'road' },
  { term: 'apoteka', icon: '💊', label: 'Apoteka', grp: 'help' },
  { term: 'bolnica', icon: '🏥', label: 'Bolnica', grp: 'help' },
  { term: '__marks__', icon: '📍', label: 'Markeri', grp: 'mine' }
]);

export const SEARCH_QUICK_CATS_EN = Object.freeze([
  { term: 'vrh', icon: '🏔', label: 'Peaks', grp: 'hike' },
  { term: 'planinarski dom', icon: '🏠', label: 'Huts', grp: 'hike' },
  { term: 'izvor', icon: '💧', label: 'Springs', grp: 'hike' },
  { term: 'jezero', icon: '🏞', label: 'Lakes', grp: 'hike' },
  { term: 'vodopad', icon: '💦', label: 'Waterfalls', grp: 'hike' },
  { term: 'vidikovac', icon: '👁', label: 'Viewpoints', grp: 'hike' },
  { term: 'kamp', icon: '⛺', label: 'Camps', grp: 'hike' },
  { term: 'parking', icon: '🅿', label: 'Parking', grp: 'road' },
  { term: 'benzinska', icon: '⛽', label: 'Fuel', grp: 'road' },
  { term: 'restoran', icon: '🍽', label: 'Food', grp: 'road' },
  { term: 'smjestaj', icon: '🛏', label: 'Lodging', grp: 'road' },
  { term: 'market', icon: '🛒', label: 'Market', grp: 'road' },
  { term: 'apoteka', icon: '💊', label: 'Pharmacy', grp: 'help' },
  { term: 'bolnica', icon: '🏥', label: 'Hospital', grp: 'help' },
  { term: '__marks__', icon: '📍', label: 'Markers', grp: 'mine' }
]);

export function getSearchQuickCats(lang = 'bs') {
  return lang === 'en' ? SEARCH_QUICK_CATS_EN : SEARCH_QUICK_CATS;
}

export const CAR_AUTO_ZOOM_PAUSE_MS = 9000;
export const CAR_SNAP_IN_M = 18;
export const CAR_SNAP_OUT_M = 40;
export const CAR_BEARING_LOCK_SPEED_MPS = 3 / 3.6; // 3 km/h stationary lock threshold

export const WEATHER_MODELS = ['icon_seamless', 'ecmwf_ifs025', 'chmi_aladin_seamless'];

export const ALPTOPO_DETAIL_TRAIL_SUBS = Object.freeze({
  path: 1, footway: 1, steps: 1, bridleway: 1, hiking: 1, trail: 1
});

export const ALPTOPO_DETAIL_POI_ALLOWED = Object.freeze({
  alpine_hut: 1, wilderness_hut: 1, shelter: 1, lean_to: 1, basic_hut: 1,
  camp_site: 1, caravan_site: 1, campsite: 1,
  drinking_water: 1, water_well: 1, spring: 1, fountain: 1, water_tap: 1,
  viewpoint: 1, waterfall: 1, guidepost: 1, route_marker: 1, saddle: 1, pass: 1,
  parking: 1, fuel: 1, restaurant: 1, cafe: 1, fast_food: 1, bar: 1, pub: 1, biergarten: 1,
  pharmacy: 1, hospital: 1, clinic: 1, supermarket: 1, grocery: 1, convenience: 1, bakery: 1,
  hotel: 1, motel: 1, hostel: 1, guest_house: 1, chalet: 1, apartment: 1, lodging: 1,
  place_of_worship: 1, castle: 1, ruins: 1, monument: 1, memorial: 1, museum: 1,
  attraction: 1, archaeological_site: 1, fort: 1, tower: 1, cave_entrance: 1, cave: 1,
  picnic_site: 1, information: 1, bus_stop: 1
});

export const ALPTOPO_DETAIL_ROAD_CLASSES = Object.freeze({
  minor: 1, unclassified: 1, residential: 1, service: 1, tertiary: 1, secondary: 1
});

/**
 * Explicit Terrarium DEM source specification shared by Alpska Topo rendering and offline downloads.
 * Keeping maxzoom=12, tileSize=256, encoding='terrarium' consistent prevents mixed-zoom hillshade seams.
 */
export const ALPTOPO_DEM_SOURCE = Object.freeze({
  id: 'alptopo-dem',
  url: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
  encoding: 'terrarium',
  tileSize: 256,
  minzoom: 7,
  maxzoom: 12
});

/**
 * Explicit OpenFreeMap MVT vector source specification for Alpska Topo.
 * Native tiles stop at maxzoom=14; higher zooms (Z15-Z19) smoothly overzoom cached Z14/Z13 tiles.
 */
export const ALPTOPO_VEC_SOURCE = Object.freeze({
  id: 'alptopo-vec',
  minzoom: 6,
  maxzoom: 14,
  overzoomMax: 19
});

/**
 * Optical zoom steps for the 2.5D Panoramski Horizont (1.0x .. 4.0x).
 */
export const HORIZON_ZOOM_STEPS = [1, 1.5, 2, 3, 4];

export const APP_THEMES = [
  {
    id: 'day',
    name: 'Alpski Dan',
    desc: 'Svijetla dnevna tema · maksimalna čitljivost na suncu',
    themeColor: '#f7fafc',
    tone: 'amber'
  },
  {
    id: 'night',
    name: 'Noćni režim',
    desc: 'Alpski škriljac · ugodno za oči u mraku',
    themeColor: '#0f1419',
    tone: 'slate'
  }
];
