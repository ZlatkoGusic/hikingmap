// ViaPeak — Pure EN/BS Offline Catalog i18n Maps & Helpers (Layer 0, 0 DOM, 0 imports)

export const OFFLINE_CONTINENTS_EN = Object.freeze({
  EU: 'Europe',
  AS: 'Asia',
  NA: 'North America',
  SA: 'South America',
  AF: 'Africa',
  OC: 'Oceania'
});

export const OFFLINE_PRESETS_EN = Object.freeze({
  balanced: Object.freeze({
    title: 'Fast',
    label: 'Fast: Vector Z13 + DEM Z12',
    shortLabel: 'Fast · Z13 + DEM Z12',
    hint: '4× fewer tiles, ideal for fast field downloads'
  }),
  full: Object.freeze({
    title: 'Detailed',
    label: 'Detailed: Vector Z14 + DEM Z12',
    shortLabel: 'Detailed · Z14 + DEM Z12',
    hint: 'Maximum detail with crisp overzoom up to Z18'
  }),
  compact: Object.freeze({
    title: 'Compact',
    label: 'Compact: Vector Z12 + DEM Z11',
    shortLabel: 'Z12 + DEM Z11',
    hint: 'Minimal storage usage'
  })
});

export const OFFLINE_REGIONS_EN = Object.freeze({
  // Europe (48)
  BA: 'Bosnia and Herzegovina',
  HR: 'Croatia',
  ME: 'Montenegro',
  RS: 'Serbia',
  SI: 'Slovenia',
  MK: 'North Macedonia',
  AL: 'Albania',
  XK: 'Kosovo',
  AT: 'Austria',
  CH: 'Switzerland',
  IT: 'Italy',
  DE: 'Germany',
  FR: 'France',
  ES: 'Spain',
  PT: 'Portugal',
  AD: 'Andorra',
  MC: 'Monaco',
  SM: 'San Marino',
  VA: 'Vatican City',
  LI: 'Liechtenstein',
  LU: 'Luxembourg',
  BE: 'Belgium',
  NL: 'Netherlands',
  GB: 'United Kingdom',
  IE: 'Ireland',
  DK: 'Denmark',
  NO: 'Norway',
  SE: 'Sweden',
  FI: 'Finland',
  IS: 'Iceland',
  FO: 'Faroe Islands',
  PL: 'Poland',
  CZ: 'Czechia',
  SK: 'Slovakia',
  HU: 'Hungary',
  RO: 'Romania',
  BG: 'Bulgaria',
  GR: 'Greece',
  CY: 'Cyprus',
  MT: 'Malta',
  MD: 'Moldova',
  UA: 'Ukraine',
  BY: 'Belarus',
  EE: 'Estonia',
  LV: 'Latvia',
  LT: 'Lithuania',
  TR: 'Turkey',
  'RU-EU': 'Russia — European Part',
  // Asia (13)
  JP: 'Japan',
  NP: 'Nepal (Himalayas)',
  GE: 'Georgia (Caucasus)',
  AE: 'United Arab Emirates',
  JO: 'Jordan',
  KR: 'South Korea',
  TH: 'Thailand',
  VN: 'Vietnam',
  MY: 'Malaysia',
  ID: 'Indonesia (Java / Bali)',
  'IN-N': 'India — North (Himalayas)',
  'CN-SW': 'China — Southwest (Tibet / Sichuan)',
  KZ: 'Kazakhstan (Almaty / Tian Shan)',
  // North America (6)
  'US-W': 'USA — West (Rockies / Sierra)',
  'US-E': 'USA — East (Appalachians)',
  'CA-W': 'Canada — West (Banff / BC)',
  'CA-E': 'Canada — East (Ontario / Quebec)',
  MX: 'Mexico (Central Peaks)',
  CR: 'Costa Rica',
  // South America (6)
  AR: 'Argentina (Andes / Patagonia)',
  CL: 'Chile (Andes)',
  PE: 'Peru (Cusco / Huaraz)',
  EC: 'Ecuador (Andes)',
  CO: 'Colombia',
  'BR-SE': 'Brazil — Southeast (Rio / SP)',
  // Africa (6)
  MA: 'Morocco (Atlas)',
  TZ: 'Tanzania (Kilimanjaro)',
  KE: 'Kenya',
  ZA: 'South Africa (Cape / Drakensberg)',
  TN: 'Tunisia',
  EG: 'Egypt (Sinai / Nile)',
  // Oceania (3)
  NZ: 'New Zealand',
  'AU-SE': 'Australia — Southeast (Alps / Tasmania)',
  'AU-W': 'Australia — Southwest (Perth)',
  // Sub-regions (19)
  'BA-CEN': 'Central Bosnia',
  'BA-HER': 'Herzegovina',
  'BA-KRA': 'Krajina',
  'BA-SIB': 'Northeast Bosnia',
  'BA-IST': 'Eastern Bosnia / Podrinje',
  'HR-CEN': 'Central Croatia & Zagreb',
  'HR-IST': 'Istria, Kvarner & Gorski Kotar',
  'HR-DAL': 'Dalmatia, Velebit & Dinara',
  'HR-SLA': 'Slavonia & Baranja',
  'ME-SJV': 'Northern Montenegro',
  'ME-JUG': 'Coast, Lovćen & Podgorica',
  'RS-VOJ': 'Vojvodina & Fruška Gora',
  'RS-ZAP': 'Western Serbia & Šumadija',
  'RS-IST': 'Eastern & Southern Serbia',
  'SI-ZAP': 'Western Slovenia (Julian Alps)',
  'SI-IST': 'Eastern Slovenia (Kamnik Alps & Pohorje)',
  'AT-ZAP': 'Tyrol & Vorarlberg',
  'AT-CEN': 'Salzburg & Carinthia',
  'AT-IST': 'Vienna, Styria & Lower Austria'
});

export const OFFLINE_REGION_DESC_EN = Object.freeze({
  'ME-JUG': 'Bay of Kotor, Orjen, Lovćen, Rumija, Lake Skadar',
  'RS-ZAP': 'Belgrade, Tara, Zlatibor, Golija, Kopaonik, Valjevo Mountains',
  'AT-IST': 'Graz, Gesäuse, Hochschwab, Schneeberg, Vienna'
});

export function localizeOfflineContinent(contOrId, lang = 'bs') {
  if (!contOrId) return null;
  const isObj = typeof contOrId === 'object';
  const id = String(isObj ? contOrId.id : contOrId || '');
  const baseName = isObj ? (contOrId.name || id) : id;
  const name = (lang === 'en' && OFFLINE_CONTINENTS_EN[id]) ? OFFLINE_CONTINENTS_EN[id] : baseName;
  return isObj ? { ...contOrId, name } : { id, name };
}

export function localizeOfflineRegion(region, lang = 'bs') {
  if (!region || typeof region !== 'object') return region;
  if (lang !== 'en') return region;
  const id = String(region.id || '');
  const name = OFFLINE_REGIONS_EN[id] || region.name;
  const desc = OFFLINE_REGION_DESC_EN[id] || region.desc;
  return desc !== undefined ? { ...region, name, desc } : { ...region, name };
}

export function localizeOfflinePreset(preset, lang = 'bs') {
  if (!preset || typeof preset !== 'object') return preset;
  if (lang !== 'en') return preset;
  const tr = OFFLINE_PRESETS_EN[String(preset.id || '')];
  return tr ? { ...preset, ...tr } : preset;
}

export function getOfflineRegionEnName(id) {
  return OFFLINE_REGIONS_EN[String(id || '')] || '';
}
