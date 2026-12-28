// ViaPeak — Pure i18n Language Resolution, Template & Locale Helpers (0 imports, 0 DOM)

export const SUPPORTED_LANGS = Object.freeze(['en', 'bs']);
export const LANG_PREFS = Object.freeze(['auto', 'en', 'bs']);

const BS_PRIMARY_SUBTAGS = Object.freeze(['bs', 'hr', 'sr', 'sh', 'cnr']);

export function normalizeLangPref(pref) {
  if (typeof pref !== 'string') return 'auto';
  const clean = pref.trim().toLowerCase();
  return LANG_PREFS.includes(clean) ? clean : 'auto';
}

function extractPrimarySubtag(tag) {
  if (typeof tag !== 'string') return '';
  const clean = tag.trim().toLowerCase();
  if (!clean) return '';
  const cut = clean.search(/[-_]/);
  return cut >= 0 ? clean.slice(0, cut) : clean;
}

export function resolveAppLang(pref, systemLanguages) {
  const normPref = normalizeLangPref(pref);
  if (normPref === 'en' || normPref === 'bs') return normPref;

  let list = [];
  if (Array.isArray(systemLanguages)) {
    list = systemLanguages;
  } else if (typeof systemLanguages === 'string' && systemLanguages.trim()) {
    list = [systemLanguages];
  }

  for (let i = 0; i < list.length; i++) {
    const primary = extractPrimarySubtag(list[i]);
    if (!primary) continue;
    if (BS_PRIMARY_SUBTAGS.includes(primary)) return 'bs';
    if (primary === 'en') return 'en';
  }
  return 'en';
}

export function formatI18nTemplate(template, vars) {
  const str = template == null ? '' : String(template);
  if (!vars || typeof vars !== 'object') return str;
  return str.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key) => {
    const val = Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : '';
    return val === null || val === undefined ? '' : String(val);
  });
}

export function getAcceptLanguageHeader(lang) {
  return lang === 'bs' ? 'bs,hr,sr-Latn,en;q=0.7' : 'en,en-US;q=0.9';
}

export function getLocaleTag(lang) {
  return lang === 'bs' ? 'bs-BA' : 'en-US';
}
