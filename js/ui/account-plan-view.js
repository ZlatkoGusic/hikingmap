// ViaPeak — Pure HTML Renderer for Account "Plan i alati" Sub-View (Level 1)
import { escHtml } from './account-profile.js';
import { getEntitlementSnapshot, getPlanCatalog } from '../core/entitlements.js';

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
  const heroTitle = snap.earlyAccess
    ? 'Rani pristup (Besplatno)'
    : (snap.plan === 'founding' ? 'ViaPeak Founding PRO' : (snap.plan === 'pro' ? 'ViaPeak PRO' : 'ViaPeak Besplatno'));
  const heroSub = snap.earlyAccess
    ? 'Trenutno su svi alati u ViaPeaku potpuno otključani bez naloga i bez naplate. Svi markeri, rute i offline mape koje spremiš ostaju zauvijek tvoji.'
    : 'Svi tvoji postojeći markeri, rute i offline mape uvijek ostaju dostupni za pregled i JSON/GPX izvoz.';

  return (
    '<div class="vp-acc-subhd">' +
      '<button type="button" class="vp-acc-back" data-acc-act="back-main" aria-label="Nazad">' + SVG_BACK + '<span>Nazad</span></button>' +
      '<b>Plan i alati</b>' +
    '</div>' +
    '<div class="vp-acc-body">' +
      '<div class="vp-acc-plan-hero">' +
        '<div class="vp-acc-plan-hero-top">' +
          '<span class="vp-acc-plan-dot" aria-hidden="true"></span>' +
          '<b>' + escHtml(heroTitle) + '</b>' +
        '</div>' +
        '<p>' + escHtml(heroSub) + '</p>' +
      '</div>' +
      renderPlanBlock('is-free', 'Besplatno zauvijek', 'Uključeno', cat.freeForever) +
      renderPlanBlock('is-account', 'Besplatan nalog · uskoro', 'Bez naplate', cat.freeAccount) +
      renderPlanBlock('is-pro', 'ViaPeak PRO · uskoro', snap.earlyAccess ? 'Otključano' : 'PRO', cat.proFeatures) +
    '</div>'
  );
}
