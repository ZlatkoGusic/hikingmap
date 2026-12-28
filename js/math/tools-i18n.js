// ViaPeak — Pure Math Tools i18n Formatter & Plural Helpers (0 DOM/window/storage, < 65L)
import { TOOLS_I18N_EN } from './tools-i18n-en.js';
import { TOOLS_I18N_BS } from './tools-i18n-bs.js';

export function mt(key, lang = 'bs', vars = null) {
  const dict = lang === 'en' ? TOOLS_I18N_EN : TOOLS_I18N_BS;
  const raw = Object.prototype.hasOwnProperty.call(dict, key)
    ? dict[key]
    : (Object.prototype.hasOwnProperty.call(TOOLS_I18N_BS, key) ? TOOLS_I18N_BS[key] : String(key || ''));
  if (!vars || typeof vars !== 'object') return raw;
  return raw.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : ''));
}

export function mtPoints(count, lang = 'bs') {
  const n = Math.max(0, Math.round(Number(count) || 0));
  if (lang === 'en') return n === 1 ? '1 point' : (n + ' points');
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return n + ' tačka';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return n + ' tačke';
  return n + ' tačaka';
}

export function mtMarkers(count, lang = 'bs') {
  const n = Math.max(0, Math.round(Number(count) || 0));
  if (lang === 'en') return n === 1 ? '1 marker' : (n + ' markers');
  return (n % 10 === 1 && n % 100 !== 11) ? (n + ' marker') : (n + ' markera');
}
