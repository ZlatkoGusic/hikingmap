// ViaPeak — Shared Legal Page Controller (EN static DOM + full BS swap, theme sync, 0 globals)
import { PRIVACY_BS } from './privacy-bs.js';
import { TERMS_BS } from './terms-bs.js';

const LANG_KEY = 'hike_lang_v1';
const THEME_KEY = 'hike_theme';
const BS_PREFIXES = ['bs', 'hr', 'sr'];
const hasOwn = (o, k) => Boolean(o && k && Object.prototype.hasOwnProperty.call(o, k));

function detectSystemLang() {
  const list = Array.isArray(navigator.languages) && navigator.languages.length
    ? navigator.languages
    : (navigator.language ? [navigator.language] : []);
  for (const tag of list) {
    const base = String(tag || '').trim().toLowerCase().split(/[-_]/)[0];
    if (BS_PREFIXES.includes(base)) return 'bs';
    if (base) return 'en';
  }
  return 'en';
}

function resolveInitialLang() {
  try {
    const qp = String(new URLSearchParams(location.search).get('lang') || '').trim().toLowerCase();
    if (qp === 'en' || qp === 'bs') return qp;
  } catch (e) {}
  try {
    const stored = String(localStorage.getItem(LANG_KEY) || '').trim().toLowerCase();
    if (stored === 'en' || stored === 'bs') return stored;
  } catch (e) {}
  return detectSystemLang();
}

function applyTheme() {
  let theme = 'day';
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === 'night' || stored === 'day') theme = stored;
    else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) theme = 'night';
  } catch (e) {}
  const meta = document.querySelector('meta[name="theme-color"]');
  if (theme === 'night') {
    document.documentElement.dataset.theme = 'night';
    if (meta) meta.setAttribute('content', '#0f1419');
  } else {
    delete document.documentElement.dataset.theme;
    if (meta) meta.setAttribute('content', '#f6f8fa');
  }
}

function captureEnglishSnapshot() {
  const ui = {};
  const aria = {};
  const sections = {};
  document.querySelectorAll('[data-lp]').forEach((el) => { ui[el.getAttribute('data-lp')] = el.innerHTML; });
  document.querySelectorAll('[data-lp-aria]').forEach((el) => {
    aria[el.getAttribute('data-lp-aria')] = el.getAttribute('aria-label') || '';
  });
  document.querySelectorAll('section[data-sec]').forEach((el) => {
    sections[el.getAttribute('data-sec')] = el.innerHTML;
  });
  return { title: document.title, ui, aria, sections };
}

function applyLangBundle(lang, bundle) {
  if (!bundle) return;
  document.documentElement.lang = lang;
  if (bundle.title) document.title = bundle.title;
  document.querySelectorAll('[data-lp]').forEach((el) => {
    const k = el.getAttribute('data-lp');
    if (hasOwn(bundle.ui, k)) el.innerHTML = bundle.ui[k];
  });
  document.querySelectorAll('[data-lp-aria]').forEach((el) => {
    const k = el.getAttribute('data-lp-aria');
    if (hasOwn(bundle.aria, k)) el.setAttribute('aria-label', bundle.aria[k]);
  });
  document.querySelectorAll('section[data-sec]').forEach((el) => {
    const k = el.getAttribute('data-sec');
    if (hasOwn(bundle.sections, k)) el.innerHTML = bundle.sections[k];
  });
  document.querySelectorAll('[data-lp-lang]').forEach((btn) => {
    btn.setAttribute('aria-pressed', btn.getAttribute('data-lp-lang') === lang ? 'true' : 'false');
  });
}

function initLegalPage() {
  applyTheme();
  const pageKind = document.body ? document.body.getAttribute('data-legal-page') : '';
  const bsBundle = pageKind === 'terms' ? TERMS_BS : PRIVACY_BS;
  const enSnapshot = captureEnglishSnapshot();
  const setLang = (nextLang, persist) => {
    const lang = nextLang === 'bs' ? 'bs' : 'en';
    applyLangBundle(lang, lang === 'bs' ? bsBundle : enSnapshot);
    if (persist) { try { localStorage.setItem(LANG_KEY, lang); } catch (e) {} }
  };
  document.querySelectorAll('[data-lp-lang]').forEach((btn) => {
    btn.addEventListener('click', () => setLang(btn.getAttribute('data-lp-lang'), true));
  });
  setLang(resolveInitialLang(), false);
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initLegalPage, { once: true });
  else initLegalPage();
}
