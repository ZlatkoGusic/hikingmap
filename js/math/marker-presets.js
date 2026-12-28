// ViaPeak — Pure Tactical Field Marker Presets, Semantic Palette & Quick Tags (0 window, 0 DOM, 0 imports)

export const MARKER_PROXIMITY_M = 15;
export const MARKER_MAX_TAGS = 8;

// Semantic 3-theme palette (Dan Topo / Satelit Dan / Alpine Night)
export const MARKER_COLORS = [
  { id: 'slate', label: 'Škriljac', labelEn: 'Slate', day: '#475569', sat: '#64748b', night: '#94a3b8' },
  { id: 'sky', label: 'Izvorska plava', labelEn: 'Sky', day: '#0284c7', sat: '#0ea5e9', night: '#38bdf8' },
  { id: 'brown', label: 'Topla smeđa', labelEn: 'Warm Brown', day: '#b45309', sat: '#d97706', night: '#f59e0b' },
  { id: 'green', label: 'Šumska zelena', labelEn: 'Green', day: '#16a34a', sat: '#22c55e', night: '#4ade80' },
  { id: 'red', label: 'Signalna crvena', labelEn: 'Red', day: '#dc2626', sat: '#ef4444', night: '#f87171' },
  { id: 'blue', label: 'Plava', labelEn: 'Blue', day: '#2563eb', sat: '#3b82f6', night: '#60a5fa' },
  { id: 'violet', label: 'Ljubičasta', labelEn: 'Violet', day: '#7c3aed', sat: '#8b5cf6', night: '#a78bfa' },
  { id: 'amber', label: 'Narandžasta', labelEn: 'Orange', day: '#d96b1f', sat: '#f09b42', night: '#e0a458' }
];

// Active 2x4 field categories (fixed semantic color per category)
export const MARKER_CATEGORIES = [
  { id: 'peak', bsId: 'vrh', label: 'Vrh', labelEn: 'Peak', defaultColor: 'slate', gpxSym: 'Summit', gpxType: 'viapeak:peak' },
  { id: 'water', bsId: 'izvor', label: 'Izvor', labelEn: 'Water', defaultColor: 'sky', gpxSym: 'Drinking Water', gpxType: 'viapeak:water' },
  { id: 'shelter', bsId: 'skloniste', label: 'Sklonište', labelEn: 'Shelter', defaultColor: 'brown', gpxSym: 'Shelter', gpxType: 'viapeak:shelter' },
  { id: 'camp', bsId: 'kamp', label: 'Kamp', labelEn: 'Camp', defaultColor: 'green', gpxSym: 'Campground', gpxType: 'viapeak:camp' },
  { id: 'hazard', bsId: 'opasnost', label: 'Opasnost', labelEn: 'Hazard', defaultColor: 'red', gpxSym: 'Danger Area', gpxType: 'viapeak:hazard' },
  { id: 'parking', bsId: 'parking', label: 'Parking', labelEn: 'Parking', defaultColor: 'blue', gpxSym: 'Parking Area', gpxType: 'viapeak:parking' },
  { id: 'view', bsId: 'vidikovac', label: 'Vidikovac', labelEn: 'Viewpoint', defaultColor: 'violet', gpxSym: 'Scenic Area', gpxType: 'viapeak:view' },
  { id: 'pin', bsId: 'tacka', label: 'Tačka', labelEn: 'Point', defaultColor: 'amber', gpxSym: 'Flag, Amber', gpxType: 'viapeak:pin' }
];

// Preserved legacy category for previously saved/imported markers (not shown in 2x4 create grid)
export const LEGACY_MARKER_CATEGORIES = [
  { id: 'junction', bsId: 'raskrsnica', label: 'Raskrsnica', labelEn: 'Junction', defaultColor: 'slate', gpxSym: 'Crossing', gpxType: 'viapeak:junction', legacy: true }
];

export const MARKER_QUICK_TAGS = {
  peak: ['Kotni kamen', 'Žig', 'Knjiga utisaka', 'Izložen vjetru', 'Signal mob.'],
  water: ['Pitka', 'Slab protok', 'Presušilo', 'Česma', 'Potok'],
  shelter: ['Otvoreno', 'Zaključano', 'Peć / drva', 'Voda blizu', 'Sklonište od oluje'],
  camp: ['Ravna podloga', 'Zaklon', 'Voda blizu', 'Mjesto za vatru', '1–2 šatora'],
  hazard: ['Odron', 'Klizavo', 'Srušena stabla', 'Strm nagib', 'Oštećena staza'],
  parking: ['Besplatan', 'Makadam', '4×4', 'Početak staze', 'Malo mjesta'],
  view: ['360°', 'Izlazak / zalazak', 'Klupa', 'Vjetrovito'],
  pin: ['Raskrsnica', 'Markacija', 'Signal mob.', 'Odmor', 'Prečica'],
  junction: ['Markacija', 'Putokaz', 'Nejasna staza', 'Signal mob.', 'Odmor']
};

export const MARKER_QUICK_TAGS_EN = Object.freeze({
  'Kotni kamen': 'Trig point',
  'Žig': 'Summit stamp',
  'Knjiga utisaka': 'Summit log',
  'Izložen vjetru': 'Wind exposed',
  'Signal mob.': 'Cell signal',
  'Pitka': 'Drinkable',
  'Slab protok': 'Low flow',
  'Presušilo': 'Dry',
  'Česma': 'Fountain',
  'Potok': 'Stream',
  'Otvoreno': 'Open',
  'Zaključano': 'Locked',
  'Peć / drva': 'Stove / wood',
  'Voda blizu': 'Water nearby',
  'Sklonište od oluje': 'Storm shelter',
  'Ravna podloga': 'Flat ground',
  'Zaklon': 'Sheltered',
  'Mjesto za vatru': 'Fire pit',
  '1–2 šatora': '1–2 tents',
  'Odron': 'Rockfall',
  'Klizavo': 'Slippery',
  'Srušena stabla': 'Fallen trees',
  'Strm nagib': 'Steep slope',
  'Oštećena staza': 'Damaged trail',
  'Besplatan': 'Free',
  'Makadam': 'Gravel road',
  '4×4': '4×4',
  'Početak staze': 'Trailhead',
  'Malo mjesta': 'Limited space',
  '360°': '360°',
  'Izlazak / zalazak': 'Sunrise / sunset',
  'Klupa': 'Bench',
  'Vjetrovito': 'Windy',
  'Raskrsnica': 'Junction',
  'Markacija': 'Trail blaze',
  'Odmor': 'Rest spot',
  'Prečica': 'Shortcut',
  'Putokaz': 'Signpost',
  'Nejasna staza': 'Faint trail'
});

const ALL_CATS = MARKER_CATEGORIES.concat(LEGACY_MARKER_CATEGORIES);
const CAT_BY_ID = Object.fromEntries(ALL_CATS.map(c => [c.id, c]));
const COLOR_BY_ID = Object.fromEntries(MARKER_COLORS.map(c => [c.id, c]));

const LEGACY_CAT_MAP = {
  peak: 'peak', vrh: 'peak', summit: 'peak', mountain: 'peak',
  water: 'water', voda: 'water', izvor: 'water', spring: 'water', 'drinking water': 'water',
  shelter: 'shelter', skloniste: 'shelter', 'sklonište': 'shelter', dom: 'shelter', hut: 'shelter', bed: 'shelter', cave: 'shelter',
  camp: 'camp', kamp: 'camp', campground: 'camp', tent: 'camp', sator: 'camp', 'šator': 'camp',
  hazard: 'hazard', danger: 'hazard', opasnost: 'hazard', 'danger area': 'hazard', aid: 'hazard', warning: 'hazard',
  parking: 'parking', auto: 'parking', 'parking area': 'parking', trailhead: 'parking', bus: 'parking',
  junction: 'junction', fork: 'junction', raskrsnica: 'junction', crossing: 'junction', bridge: 'junction',
  view: 'view', vidikovac: 'view', viewpoint: 'view', 'scenic area': 'view', photo: 'view',
  pin: 'pin', tacka: 'pin', 'tačka': 'pin', other: 'pin', food: 'pin', wc: 'pin', flag: 'pin', star: 'pin'
};

export function normalizeMarkerCategory(raw) {
  if (typeof raw !== 'string') return 'pin';
  const cleaned = raw.trim().toLowerCase().replace(/^viapeak:/, '').split(':')[0].trim();
  if (CAT_BY_ID[cleaned]) return cleaned;
  return LEGACY_CAT_MAP[cleaned] || 'pin';
}

export function getMarkerCategory(catId) {
  return CAT_BY_ID[normalizeMarkerCategory(catId)] || CAT_BY_ID.pin;
}

export function getMarkerCategoryLabel(catId, lang = 'bs') {
  const c = getMarkerCategory(catId);
  return lang === 'en' ? (c.labelEn || c.label) : c.label;
}

export function normalizeMarkerColor(raw, catId = 'pin') {
  if (typeof raw === 'string') {
    const key = raw.trim().toLowerCase();
    if (COLOR_BY_ID[key]) return key;
  }
  return getMarkerCategory(catId).defaultColor;
}

export function getMarkerColor(colorId, catId = 'pin') {
  return COLOR_BY_ID[normalizeMarkerColor(colorId, catId)] || COLOR_BY_ID.amber;
}

export function getMarkerColorLabel(colorId, catId = 'pin', lang = 'bs') {
  const c = getMarkerColor(colorId, catId);
  return lang === 'en' ? (c.labelEn || c.label) : c.label;
}

export function getMarkerCategoryFill(catId, theme = 'day', customColor = null) {
  const th = theme === 'night' ? 'night' : (theme === 'sat' ? 'sat' : 'day');
  const colDef = getMarkerColor(customColor, catId);
  return colDef[th] || colDef.day;
}

export function getMarkerQuickTags(catId) {
  const norm = normalizeMarkerCategory(catId);
  const list = MARKER_QUICK_TAGS[norm] || MARKER_QUICK_TAGS.pin;
  return list.slice();
}

export function getMarkerQuickTagLabel(tag, lang = 'bs') {
  const s = typeof tag === 'string' ? tag.trim() : '';
  if (!s) return '';
  if (lang === 'en') return MARKER_QUICK_TAGS_EN[s] || s;
  return s;
}

export function normalizeMarkerTags(rawTags) {
  if (!Array.isArray(rawTags)) return [];
  const seen = new Set();
  const out = [];
  for (let i = 0; i < rawTags.length; i++) {
    const t = typeof rawTags[i] === 'string' ? rawTags[i].trim().slice(0, 40) : '';
    if (!t) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
    if (out.length >= MARKER_MAX_TAGS) break;
  }
  return out;
}

export function filterMarkerTagsForCategory(tags, catId) {
  const allowed = new Set(getMarkerQuickTags(catId).map(t => t.toLowerCase()));
  const norm = normalizeMarkerTags(tags);
  return norm.filter(t => allowed.has(t.toLowerCase()));
}

export function toggleMarkerTagInList(tags, tagLabel) {
  const label = typeof tagLabel === 'string' ? tagLabel.trim().slice(0, 40) : '';
  if (!label) return normalizeMarkerTags(tags);
  const cur = normalizeMarkerTags(tags);
  const key = label.toLowerCase();
  const idx = cur.findIndex(t => t.toLowerCase() === key);
  if (idx >= 0) {
    return cur.slice(0, idx).concat(cur.slice(idx + 1));
  }
  if (cur.length >= MARKER_MAX_TAGS) return cur;
  return cur.concat([label]);
}
