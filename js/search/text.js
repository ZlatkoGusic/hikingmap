// ViaPeak — Search Transliteration, Normalization, Categories & Query Parsing (Nivo 0)
import { getLang } from '../core/i18n.js';

export const CYR = {};
'АБВГДЂЕЖЗИЈКЛЉМНЊОПРСТЋУФХЦЧЏШ'.split('').forEach((c, i) => {
  const l = ['A', 'B', 'V', 'G', 'D', 'Đ', 'E', 'Ž', 'Z', 'I', 'J', 'K', 'L', 'Lj', 'M', 'N', 'Nj', 'O', 'P', 'R', 'S', 'T', 'Ć', 'U', 'F', 'H', 'C', 'Č', 'Dž', 'Š'][i];
  CYR[c] = l;
  CYR[c.toLowerCase()] = l.toLowerCase();
});

export const tr = s => String(s || '').replace(/[\u0400-\u04FF]/g, c => CYR[c] || c);

export const norm = s => tr(s)
  .toLowerCase()
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/đ/g, 'd')
  .replace(/dj/g, 'd');

export function cleanLbl(s) {
  const txt = tr(s).trim();
  if (!txt || txt.indexOf('/') < 0) return txt;
  const seen = new Set(), parts = [];
  for (const seg of txt.split(/\s*\/\s*/)) {
    const t = seg.trim();
    const k = norm(t);
    if (t && !seen.has(k)) { seen.add(k); parts.push(t); }
  }
  return parts.join(' / ');
}

export const H = [['tourism', 'alpine_hut|wilderness_hut'], ['amenity', 'shelter']];
export const SPR = [['natural', 'spring'], ['amenity', 'drinking_water']];
export const WF = [['waterway', 'waterfall']];
export const CV = [['natural', 'cave_entrance']];
export const FOOD = [['amenity', 'restaurant|cafe|fast_food|bar|pub']];
export const BED = [['tourism', 'hotel|guest_house|hostel|motel|chalet|apartment']];
export const MED = [['amenity', 'hospital|clinic']];
export const SHOP = [['shop', 'supermarket|convenience|general']];

export const CAT = {
  dom: H, domovi: H, planinarski: H, koliba: H, skloniste: H, bivak: H, hut: H, huts: H, shelter: H,
  vrh: [['natural', 'peak']], vrhovi: [['natural', 'peak']], peak: [['natural', 'peak']], peaks: [['natural', 'peak']],
  jezero: [['natural', 'water']], jezera: [['natural', 'water']], lake: [['natural', 'water']], lakes: [['natural', 'water']],
  izvor: SPR, izvori: SPR, vrelo: SPR, cesma: SPR, voda: SPR, spring: SPR, springs: SPR, water: SPR,
  vodopad: WF, vodopadi: WF, slap: WF, waterfall: WF, waterfalls: WF,
  pecina: CV, pecine: CV, spilja: CV, cave: CV, caves: CV,
  vidikovac: [['tourism', 'viewpoint']], vidikovci: [['tourism', 'viewpoint']], viewpoint: [['tourism', 'viewpoint']], viewpoints: [['tourism', 'viewpoint']],
  kamp: [['tourism', 'camp_site']], kampovi: [['tourism', 'camp_site']], camp: [['tourism', 'camp_site']], camps: [['tourism', 'camp_site']], camping: [['tourism', 'camp_site']],
  parking: [['amenity', 'parking']], parkiraliste: [['amenity', 'parking']], garaza: [['amenity', 'parking']],
  restoran: FOOD, restorani: FOOD, kafic: FOOD, kafana: FOOD, hrana: FOOD, kafa: FOOD, restaurant: FOOD, restaurants: FOOD, food: FOOD, cafe: FOOD,
  hotel: BED, apartman: BED, smjestaj: BED, prenociste: BED, lodging: BED, stay: BED, hostel: BED,
  benzinska: [['amenity', 'fuel']], benzinske: [['amenity', 'fuel']], pumpa: [['amenity', 'fuel']], gorivo: [['amenity', 'fuel']], fuel: [['amenity', 'fuel']], gas: [['amenity', 'fuel']], petrol: [['amenity', 'fuel']],
  apoteka: [['amenity', 'pharmacy']], apoteke: [['amenity', 'pharmacy']], pharmacy: [['amenity', 'pharmacy']],
  bolnica: MED, bolnice: MED, ambulanta: MED, klinika: MED, hitna: MED, hospital: MED, clinic: MED,
  market: SHOP, marketi: SHOP, prodavnica: SHOP, trgovina: SHOP, supermarket: SHOP, shop: SHOP,
  bankomat: [['amenity', 'atm']], atm: [['amenity', 'atm']]
};

export const FILL = new Set([
  'planina', 'planinski', 'masiv', 'mount', 'mt', 'na', 'u', 'i', 'kod', 'blizu', 'oko', 'grad', 'selo',
  'near', 'in', 'at', 'by', 'of', 'the'
]);

export const KIND = {
  peak: 'Vrh', alpine_hut: 'Planinarski dom', wilderness_hut: 'Koliba', shelter: 'Sklonište',
  spring: 'Izvor', drinking_water: 'Česma / pitka voda', water: 'Jezero', lake: 'Jezero',
  reservoir: 'Akumulacija', pond: 'Jezero', waterfall: 'Vodopad', cave_entrance: 'Pećina',
  viewpoint: 'Vidikovac', camp_site: 'Kamp', hotel: 'Hotel', guest_house: 'Smještaj',
  hostel: 'Hostel', motel: 'Motel', chalet: 'Brvnara', apartment: 'Apartman',
  restaurant: 'Restoran', cafe: 'Kafić', bar: 'Bar', pub: 'Pub', fast_food: 'Brza hrana',
  parking: 'Parkiralište', parking_space: 'Parking', fuel: 'Benzinska',
  saddle: 'Sedlo', ridge: 'Greben', mountain_range: 'Planina', massif: 'Masiv',
  valley: 'Dolina', city: 'Grad', town: 'Grad', village: 'Selo', hamlet: 'Zaselak',
  locality: 'Lokalitet', suburb: 'Naselje', neighbourhood: 'Kvart', quarter: 'Naselje',
  region: 'Regija', protected_area: 'Zaštićeno područje', nature_reserve: 'Rezervat',
  national_park: 'Nacionalni park', mountain_pass: 'Prijevoj', pharmacy: 'Apoteka',
  hospital: 'Bolnica', clinic: 'Ambulanta', atm: 'Bankomat', bank: 'Banka',
  supermarket: 'Market', convenience: 'Trgovina', general: 'Trgovina', bakery: 'Pekara',
  bus_stop: 'Autobuska stanica', bus_station: 'Autobuska stanica', train_station: 'Željeznička stanica',
  residential: 'Ulica', tertiary: 'Cesta', secondary: 'Cesta', primary: 'Magistrala',
  trunk: 'Magistrala', unclassified: 'Put', service: 'Prilaz', living_street: 'Ulica',
  pedestrian: 'Šetalište', road: 'Put', footway: 'Staza', path: 'Staza', track: 'Makadam',
  stream: 'Potok', river: 'Rijeka', forest: 'Šuma', wood: 'Šuma', meadow: 'Livada',
  building: 'Objekt', house: 'Kuća', place_of_worship: 'Bogomolja', school: 'Škola'
};

export const KIND_EN = {
  peak: 'Peak', alpine_hut: 'Mountain hut', wilderness_hut: 'Cabin', shelter: 'Shelter',
  spring: 'Spring', drinking_water: 'Drinking water', water: 'Lake', lake: 'Lake',
  reservoir: 'Reservoir', pond: 'Pond', waterfall: 'Waterfall', cave_entrance: 'Cave',
  viewpoint: 'Viewpoint', camp_site: 'Camp', hotel: 'Hotel', guest_house: 'Guesthouse',
  hostel: 'Hostel', motel: 'Motel', chalet: 'Chalet', apartment: 'Apartment',
  restaurant: 'Restaurant', cafe: 'Cafe', bar: 'Bar', pub: 'Pub', fast_food: 'Fast food',
  parking: 'Parking', parking_space: 'Parking', fuel: 'Fuel',
  saddle: 'Pass', ridge: 'Ridge', mountain_range: 'Mountain', massif: 'Massif',
  valley: 'Valley', city: 'City', town: 'Town', village: 'Village', hamlet: 'Hamlet',
  locality: 'Locality', suburb: 'Suburb', neighbourhood: 'Neighborhood', quarter: 'Quarter',
  region: 'Region', protected_area: 'Protected area', nature_reserve: 'Nature reserve',
  national_park: 'National park', mountain_pass: 'Mountain pass', pharmacy: 'Pharmacy',
  hospital: 'Hospital', clinic: 'Clinic', atm: 'ATM', bank: 'Bank',
  supermarket: 'Supermarket', convenience: 'Shop', general: 'Shop', bakery: 'Bakery',
  bus_stop: 'Bus stop', bus_station: 'Bus station', train_station: 'Train station',
  residential: 'Street', tertiary: 'Road', secondary: 'Road', primary: 'Highway',
  trunk: 'Highway', unclassified: 'Road', service: 'Access road', living_street: 'Street',
  pedestrian: 'Walkway', road: 'Road', footway: 'Trail', path: 'Trail', track: 'Track',
  stream: 'Stream', river: 'River', forest: 'Forest', wood: 'Forest', meadow: 'Meadow',
  building: 'Building', house: 'House', place_of_worship: 'Place of worship', school: 'School'
};

export const RAW_KIND_SKIP = new Set([
  'yes', 'no', 'true', 'false', 'administrative', 'boundary', 'multipolygon'
]);

export const kindLabel = (v, lang = getLang()) => {
  const k = String(v || '').toLowerCase();
  if (!k || RAW_KIND_SKIP.has(k)) return '';
  return (lang === 'en' ? KIND_EN[k] : KIND[k]) || KIND[k] || '';
};

export function parseQ(q) {
  const cats = new Map(), toks = [];
  for (const w of norm(q).split(/[^a-z0-9]+/).filter(Boolean)) {
    if (CAT[w]) CAT[w].forEach(c => cats.set(c.join('='), c));
    else if (!FILL.has(w)) toks.push(w);
  }
  return { toks, cats: [...cats.values()] };
}
