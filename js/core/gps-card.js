// ViaPeak — Core GPS Location Info Card ("Ti si ovdje", Level 1)
import { coreState, $, brg, fmtLL } from './state.js';
import { t } from './i18n.js';

export function closeGpsLocCard() {
  const ip = $('ip');
  if (coreState.info && coreState.info.querySelector('[data-vp-tool="gps-loc"]')) {
    coreState.info.onclick = null;
    coreState.info.innerHTML = '';
  }
  if (ip) {
    ip.classList.remove('open', 'vp-host', 'vp-expanded', 'route-dock', 'rad-panel');
    if (ip.hasAttribute('style')) ip.removeAttribute('style');
  }
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}

export function renderGpsLocCard() {
  const ip = $('ip');
  if (!ip || !coreState.info || !coreState.me) return;
  if (ip.hasAttribute('style')) ip.removeAttribute('style');
  ip.classList.remove('route-dock', 'rad-panel', 'vp-expanded');
  ip.classList.add('open', 'vp-host');
  const accOk = typeof meAcc === 'number' && Number.isFinite(meAcc) && meAcc > 0;
  const accStr = accOk ? ' (±' + Math.round(meAcc) + ' m)' : '';
  const altOk = typeof meAlt === 'number' && Number.isFinite(meAlt);
  const altRow = altOk
    ? '<div class="vp-gps-row"><span>' + t('gps.alt') + '</span><b>' + Math.round(meAlt) + ' m</b></div>'
    : '';
  coreState.info.innerHTML =
    '<div class="vp-card vp-gps-card" data-vp-tool="gps-loc">' +
      '<div class="vp-gps-hd">' +
        '<span class="vp-gps-title">' + t('gps.youAreHere') + '</span>' +
        '<button type="button" class="vp-gps-x" data-vp-act="gps-close" aria-label="' + t('tool.close') + '">' +
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>' +
        '</button>' +
      '</div>' +
      '<div class="vp-gps-rows">' +
        '<div class="vp-gps-row"><span>' + t('gps.coords') + '</span><b>' + fmtLL(coreState.me) + accStr + '</b></div>' +
        altRow +
        '<div class="vp-gps-row"><span>' + t('gps.heading') + '</span><b>' + brg(hdg) + '</b></div>' +
      '</div>' +
    '</div>';
  coreState.info.onclick = (ev) => {
    const btn = ev.target && ev.target.closest ? ev.target.closest('[data-vp-act="gps-close"]') : null;
    if (!btn) return;
    ev.stopPropagation();
    closeGpsLocCard();
  };
}
