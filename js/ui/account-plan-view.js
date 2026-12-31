// ViaPeak — Pure HTML Renderer for Account "Plan & Tools" Sub-View (Level 1)
import { escHtml } from './account-profile.js';
import { getEntitlementSnapshot, getPlanCatalog } from '../core/entitlements.js';
import { t } from '../core/i18n.js';

const SVG_BACK = '<svg class="uiIco sm" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>';

function renderPlanBlock(cls, title, badge, items) {
  const rows = items.map(item => '<li>' + escHtml(item) + '</li>').join('');
  return (
    '<section class="vp-acc-plan-card ' + cls + '">' +
      '<div class="vp-acc-plan-head">' +
        '<b>' + escHtml(title) + '</b>' +
        '<span class="vp-acc-plan-tag">' + escHtml(badge) + '</span>' +
      '</div>' +
      '<ul class="vp-acc-plan-list">' + rows + '</ul>' +
    '</section>'
  );
}

export function renderAccountPlanView() {
  const snap = getEntitlementSnapshot();
  const cat = getPlanCatalog();
  const back = escHtml(t('acc.back'));
  const heroTitle = snap.earlyAccess
    ? t('plan.heroEarly')
    : (snap.plan === 'founding' ? t('plan.heroFounding') : (snap.plan === 'pro' ? t('plan.heroPro') : t('plan.heroFree')));
  const heroSub = snap.earlyAccess ? t('plan.heroSubEarly') : t('plan.heroSubPaid');

  return (
    '<div class="vp-f-grip-wrap" aria-hidden="true"><span class="vp-f-grip"></span></div>' +
    '<div class="vp-acc-subhd">' +
      '<button type="button" class="vp-acc-back" data-acc-act="back-sub" aria-label="' + back + '">' + SVG_BACK + '<span>' + back + '</span></button>' +
      '<b>' + escHtml(t('plan.title')) + '</b>' +
    '</div>' +
    '<div class="vp-acc-body">' +
      '<div class="vp-acc-plan-hero">' +
        '<div class="vp-acc-plan-hero-top">' +
          '<span class="vp-acc-plan-dot" aria-hidden="true"></span>' +
          '<b>' + escHtml(heroTitle) + '</b>' +
        '</div>' +
        '<p>' + escHtml(heroSub) + '</p>' +
      '</div>' +
      renderPlanBlock('is-free', t('plan.secFree'), t('plan.badgeIncluded'), cat.freeForever) +
      renderPlanBlock('is-account', t('plan.secAccount'), t('plan.badgeNoCharge'), cat.freeAccount) +
      renderPlanBlock('is-pro', t('plan.secPro'), snap.earlyAccess ? t('plan.badgeUnlocked') : t('plan.badgePro'), cat.proFeatures) +
    '</div>'
  );
}
