// ViaPeak — Runtime i18n Engine (English default + Auto system language, 0 new globals)
import {
  normalizeLangPref,
  resolveAppLang,
  formatI18nTemplate,
  getAcceptLanguageHeader,
  getLocaleTag
} from '../math/i18n-math.js';
import { EN_SHELL } from '../i18n/en-shell.js';
import { BS_SHELL } from '../i18n/bs-shell.js';
import { EN_ACCOUNT } from '../i18n/en-account.js';
import { BS_ACCOUNT } from '../i18n/bs-account.js';
import { EN_NAV } from '../i18n/en-nav.js';
import { BS_NAV } from '../i18n/bs-nav.js';
import { EN_COMPASS } from '../i18n/en-compass.js';
import { BS_COMPASS } from '../i18n/bs-compass.js';
import { EN_TOOLS } from '../i18n/en-tools.js';
import { BS_TOOLS } from '../i18n/bs-tools.js';
import { EN_PLAN } from '../i18n/en-plan.js';
import { BS_PLAN } from '../i18n/bs-plan.js';
import { EN_OFFLINE } from '../i18n/en-offline.js';
import { BS_OFFLINE } from '../i18n/bs-offline.js';
import { EN_SEARCH } from '../i18n/en-search.js';
import { BS_SEARCH } from '../i18n/bs-search.js';
import { EN_HORIZON } from '../i18n/en-horizon.js';
import { BS_HORIZON } from '../i18n/bs-horizon.js';

export const LANG_STORAGE_KEY = 'hike_lang_v1';

const _bundles = { en: {}, bs: {} };
const _listeners = new Set();
let _pref = 'auto';
let _lang = 'en';
let _initialized = false;

export function registerI18nBundle(lang, dict) {
  if ((lang !== 'en' && lang !== 'bs') || !dict || typeof dict !== 'object') return;
  Object.assign(_bundles[lang], dict);
}

registerI18nBundle('en', EN_SHELL);
registerI18nBundle('en', EN_ACCOUNT);
registerI18nBundle('en', EN_NAV);
registerI18nBundle('en', EN_COMPASS);
registerI18nBundle('en', EN_TOOLS);
registerI18nBundle('en', EN_PLAN);
registerI18nBundle('en', EN_OFFLINE);
registerI18nBundle('en', EN_SEARCH);
registerI18nBundle('en', EN_HORIZON);
registerI18nBundle('bs', BS_SHELL);
registerI18nBundle('bs', BS_ACCOUNT);
registerI18nBundle('bs', BS_NAV);
registerI18nBundle('bs', BS_COMPASS);
registerI18nBundle('bs', BS_TOOLS);
registerI18nBundle('bs', BS_PLAN);
registerI18nBundle('bs', BS_OFFLINE);
registerI18nBundle('bs', BS_SEARCH);
registerI18nBundle('bs', BS_HORIZON);

function readSystemLanguages() {
  if (typeof navigator === 'undefined') return [];
  if (Array.isArray(navigator.languages) && navigator.languages.length > 0) return navigator.languages;
  return navigator.language ? [navigator.language] : [];
}

function readStoredPref() {
  try {
    return typeof localStorage !== 'undefined' ? normalizeLangPref(localStorage.getItem(LANG_STORAGE_KEY)) : 'auto';
  } catch (e) {
    return 'auto';
  }
}

function syncHtmlLang(lang) {
  if (typeof document !== 'undefined' && document.documentElement && document.documentElement.lang !== lang) {
    document.documentElement.lang = lang;
  }
}

function ensureResolved() {
  if (!_initialized) {
    _pref = readStoredPref();
    _lang = resolveAppLang(_pref, readSystemLanguages());
  }
}

export function t(key, vars) {
  ensureResolved();
  const dict = _bundles[_lang] || _bundles.en;
  const raw = Object.prototype.hasOwnProperty.call(dict, key)
    ? dict[key]
    : (Object.prototype.hasOwnProperty.call(_bundles.en, key) ? _bundles.en[key] : key);
  return formatI18nTemplate(raw, vars);
}

const ATTR_MAP = [
  ['data-i18n-aria', 'aria-label'],
  ['data-i18n-title', 'title'],
  ['data-i18n-placeholder', 'placeholder']
];

export function applyDomI18n(root) {
  const scope = root || (typeof document !== 'undefined' ? document : null);
  if (!scope || typeof scope.querySelectorAll !== 'function') return;

  scope.querySelectorAll('[data-i18n]').forEach(el => {
    if (el.children && el.children.length > 0) return; // Never wipe SVG/child elements
    const key = el.getAttribute('data-i18n');
    if (!key) return;
    const val = t(key);
    if (el.textContent !== val) el.textContent = val;
  });

  for (const [dataAttr, domAttr] of ATTR_MAP) {
    scope.querySelectorAll('[' + dataAttr + ']').forEach(el => {
      const key = el.getAttribute(dataAttr);
      if (!key) return;
      const val = t(key);
      if (el.getAttribute(domAttr) !== val) el.setAttribute(domAttr, val);
    });
  }
}

export function initI18n() {
  if (_initialized) return _lang;
  _initialized = true;
  _pref = readStoredPref();
  _lang = resolveAppLang(_pref, readSystemLanguages());
  syncHtmlLang(_lang);
  applyDomI18n();
  return _lang;
}

export function getLangPref() {
  ensureResolved();
  return _pref;
}

export function getLang() {
  ensureResolved();
  return _lang;
}

export function getAppAcceptLanguage() {
  return getAcceptLanguageHeader(getLang());
}

export function getAppLocaleTag() {
  return getLocaleTag(getLang());
}

export function setLangPref(nextPref, opts = {}) {
  const prevLang = getLang();
  const prevPref = _pref;
  _pref = normalizeLangPref(nextPref);
  _initialized = true;
  if (opts.persist !== false) {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(LANG_STORAGE_KEY, _pref); } catch (e) {}
  }
  _lang = resolveAppLang(_pref, readSystemLanguages());
  syncHtmlLang(_lang);
  applyDomI18n();
  if (_lang !== prevLang || _pref !== prevPref) {
    const payload = { lang: _lang, pref: _pref, prevLang, prevPref };
    _listeners.forEach(fn => { try { fn(payload); } catch (e) {} });
  }
  return _lang;
}

export function onLangChange(fn) {
  if (typeof fn !== 'function') return () => {};
  _listeners.add(fn);
  return () => { _listeners.delete(fn); };
}
