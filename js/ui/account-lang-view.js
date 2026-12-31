// ViaPeak — Pure HTML Renderer for Account "Language" Sub-Screen (ViaPeak Field, Level 2)
import { escHtml } from './account-profile.js';
import { t, getLangPref, getLang } from '../core/i18n.js';

const SVG_CHK = '<svg class="uiIco sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

export function getAccountLangValueText(langPref = getLangPref(), lang = getLang()) {
  if (langPref === 'bs') return t('acc.langNameBs');
  if (langPref === 'en') return t('acc.langNameEn');
  const code = String(lang || 'en').toUpperCase();
  return t('acc.langAutoVal', { code });
}

function langOptionRow(val, title, sub, active) {
  return (
    '<button type="button" class="vp-acc-row vp-f-lang-row' + (active ? ' is-on' : '') +
      '" data-acc-act="set-lang" data-lang="' + escHtml(val) + '" role="radio" aria-checked="' + (active ? 'true' : 'false') + '">' +
      '<span class="vp-acc-row-txt"><b>' + escHtml(title) + '</b>' + (sub ? '<small>' + escHtml(sub) + '</small>' : '') + '</span>' +
      '<span class="vp-f-lang-chk" aria-hidden="true">' + (active ? SVG_CHK : '') + '</span>' +
    '</button>'
  );
}

export function renderAccountLangView() {
  const pref = getLangPref();
  const lang = getLang();
  const detectedName = lang === 'bs' ? t('acc.langNameBs') : t('acc.langNameEn');

  return (
    '<div class="vp-acc-subhd">' +
      '<b>' + escHtml(t('acc.langTitle')) + '</b>' +
    '</div>' +
    '<div class="vp-acc-body">' +
      '<div class="vp-acc-group vp-f-lang-list" role="radiogroup" aria-label="' + escHtml(t('acc.langTitle')) + '">' +
        langOptionRow('auto', t('acc.langAutoTitle'), t('acc.langAutoSub', { lang: detectedName }), pref === 'auto') +
        langOptionRow('bs', t('acc.langNameBs'), t('acc.langNativeBs'), pref === 'bs') +
        langOptionRow('en', t('acc.langNameEn'), t('acc.langNativeEn'), pref === 'en') +
      '</div>' +
    '</div>'
  );
}
