// ViaPeak — Navigation HUD renderers: slope, return pointer, turns/lanes, trail ETA, route waiting and direct nav (Level 2)
import { navState } from './state.js';
import { t, getLang } from '../core/i18n.js';
import { playTurnBeep, turnSvg, laneSvg } from './audio.js';
import { sunTimes, hm } from './scale-sun-sos.js';
import { getNavAlertPillModel, renderNavAlertPillHtml, rememberNavEtaContext, syncNavRzBtnVisibility } from './nav-rz-camera.js';

export function setNavSlopeUi(sl) {
  const el = $('navSlope');
  if (!el) return;
  el.className = 'navSlope';
  if (!sl) { el.classList.add('hide'); el.textContent = ''; return; }
  const cls = sl.pct >= 12 ? 'slope-steep-up' : sl.pct >= 5 ? 'slope-up' : sl.pct <= -12 ? 'slope-steep-down' : sl.pct <= -5 ? 'slope-down' : '';
  if (cls) el.classList.add(cls);
  el.textContent = sl.arrow + ' ' + sl.label;
}

export function renderReturnPointerUi(ptr) {
  const box = $('navTurn'), ico = $('navTurnIco'), dst = $('navTurnDist'), lBox = $('navLanes');
  if (!box || !ico || !dst) return;
  box.className = 'navTurn turn-return';
  if (lBox) { lBox.className = 'navLanes hide'; lBox.innerHTML = ''; }
  const navCard = $('nav');
  if (navCard) navCard.classList.remove('nav-approach', 'nav-imminent');
  if (!navState.navT.returnPtrOn || !ico.querySelector('.retPtrArrow')) {
    ico.innerHTML =
      '<svg class="retPtrSvg" viewBox="-30 -30 60 60" aria-hidden="true">' +
        '<circle r="26" fill="none" stroke="rgba(255,255,255,.34)" stroke-width="2.2" stroke-dasharray="4 4"/>' +
        '<g class="retPtrArrow" transform="rotate(' + ptr.rotDeg.toFixed(1) + ')">' +
          '<path d="M0-21L13.5 15L0 8.5L-13.5 15Z" fill="#ffffff"/>' +
        '</g>' +
      '</svg>';
    navState.navT.returnPtrOn = true;
  } else {
    const g = ico.querySelector('.retPtrArrow');
    if (g) g.setAttribute('transform', 'rotate(' + ptr.rotDeg.toFixed(1) + ')');
  }
  dst.textContent = HikeMath.fmtTurnDist(ptr.distM, getLang());
}

export function renderTurnUi(nt, atEnd, doneD = 0) {
  const box = $('navTurn'), ico = $('navTurnIco'), dst = $('navTurnDist'), lBox = $('navLanes');
  if (!box || !ico || !dst) return;
  if (navState.navT) navState.navT.returnPtrOn = false;
  box.className = 'navTurn';
  const lg = HikeMath.selectActiveLaneGuidance({
    navProfile: navState.navT ? navState.navT.prof : '',
    atEnd,
    nextTurn: nt,
    turns: navState.navT && navState.navT.rt ? navState.navT.rt.turns : null,
    cumD: navState.navT && navState.navT.rt ? navState.navT.rt.cumD : null,
    doneD
  });
  if (lBox) {
    if (lg && Array.isArray(lg.lanes) && lg.lanes.length >= 2) {
      lBox.className = 'navLanes' + (lg.imminent ? ' lane-imminent' : '');
      lBox.innerHTML = lg.lanes.map(l =>
        '<div class="laneCell ' + (l.active ? 'active' : (l.valid ? 'valid' : 'off')) + '">' + laneSvg(l) + '</div>'
      ).join('');
    } else {
      lBox.className = 'navLanes hide';
      lBox.innerHTML = '';
    }
  }
  if ($('gPlaceSign') && $('gPlaceSign').classList.contains('on') && typeof gPositionPlaceSign === 'function') gPositionPlaceSign();
  const navCard = $('nav');
  if (navCard) navCard.classList.remove('nav-approach', 'nav-imminent');
  if (atEnd || !nt || nt.type === 'finish') {
    box.classList.add('turn-finish');
    ico.innerHTML = turnSvg('finish', 0);
    dst.textContent = atEnd ? '✓' : t('nav.goalShort');
    return;
  }
  if (nt.urgency === 'imminent') {
    box.classList.add('turn-imminent');
    if (navCard) navCard.classList.add('nav-imminent');
  } else if (nt.urgency === 'approach') {
    box.classList.add('turn-approach');
    if (navCard) navCard.classList.add('nav-approach');
  }
  ico.innerHTML = turnSvg(nt.type, nt.exitNo, nt.exitAngleDeg);
  dst.textContent = HikeMath.fmtTurnDist(nt.distM, getLang());
}

export const NAV_ICO = {
  clock: '<svg class="navIco navClkIco" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  warn: '<svg class="navIco" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2.5 20h19L12 3Z"/><path d="M12 9.5v4.5"/><path d="M12 17h.01"/></svg>',
  moon: '<svg class="navIco" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.8 6.8 0 0 0 10.5 10.5Z"/></svg>',
  check: '<svg class="navIco" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5 9.8 17.2 19 8"/></svg>'
};

export function formatNavDurationHtml(ms, atEnd, pf) {
  if (atEnd) return '<span class="navDurWrap">' + NAV_ICO.check + '<span>' + esc(t('nav.doneShort')) + '</span></span>';
  const txt = esc(HikeMath.fmtDurationShort(ms));
  if (pf === 'car') return txt;
  return '<span class="navDurWrap">' + NAV_ICO.clock + '<span>' + txt + '</span></span>';
}

export function renderTrailEtaHtml(etaDate, sunObj, hasFix, refPt = null) {
  const pf = (navState.navT && navState.navT.prof) || 'trail';
  rememberNavEtaContext(etaDate, sunObj, hasFix, refPt);
  syncNavRzBtnVisibility(refPt);
  const etaPart = hasFix && etaDate
    ? '<span class="etaAt">' + esc(t('nav.etaAt')) + ' <b>' + hm(etaDate) + '</b></span>'
    : '<span class="etaAt is-wait">' + esc(t('nav.waitGpsShort')) + '</span>';
  const pill = getNavAlertPillModel({ etaDate, sunObj, hasFix, refPt, profile: pf, lang: getLang() });
  return etaPart + renderNavAlertPillHtml(pill);
}

export function renderRouteWaitingHud(rt, pf, estTotalMs) {
  const lang = getLang();
  $('nav').classList.remove('off-trail');
  const nt0 = HikeMath.getNextTurn(rt.turns, rt.cumD, 0, rt.totalD, pf, lang);
  navState.navT.lastTurn = nt0;
  renderTurnUi(nt0, false, 0);
  const isFin0 = !nt0 || nt0.type === 'finish';
  const dest0 = HikeMath.buildNavDestinationTexts({
    atEnd: false,
    isFinishTurn: isFin0,
    hasFix: false,
    routeName: navState.navT.name,
    turnLabel: nt0 && nt0.idx >= 0 ? nt0.label : '',
    turnName: nt0 && nt0.idx >= 0 ? nt0.name : '',
    turnDistText: nt0 ? HikeMath.fmtTurnDist(nt0.distM, lang) : '',
    remDistText: fmtD(rt.totalD),
    profile: pf,
    lang
  });
  $('navD').textContent = dest0.distMain;
  if ($('navDLbl')) $('navDLbl').textContent = dest0.distLbl;
  $('navB').innerHTML = formatNavDurationHtml(estTotalMs, false, pf);
  if ($('navBLbl')) $('navBLbl').textContent = t('nav.lblDrive');
  const ref0 = rt.pts && rt.pts[0] ? rt.pts[0] : null;
  const sun0 = ref0 ? sunTimes(new Date(), ref0.lat, ref0.lng) : null;
  if ($('navEta')) $('navEta').innerHTML = renderTrailEtaHtml(null, sun0, false, ref0);
  if (pf === 'car') {
    if ($('navCarLbl')) $('navCarLbl').textContent = t('nav.lblEta');
    if ($('navCarTime')) { $('navCarTime').textContent = t('nav.hudNoGps'); $('navCarTime').classList.add('is-wait'); }
    if ($('navCarWarn')) $('navCarWarn').textContent = '';
  }
  setNavSlopeUi(pf !== 'car' && rt.hasAlt ? HikeMath.calcRouteSlopePct(rt.pts, rt.cumD, 0, 80) : null);
  if (pf === 'car') {
    $('navE').textContent = t('nav.profileCar');
  } else if (rt.hasAlt) {
    const s0 = rt.pts[0] && rt.pts[0].alt != null ? Math.round(rt.pts[0].alt) : null;
    $('navE').innerHTML = s0 != null ? '<b class="curAlt">' + s0 + ' m</b>' : esc(t('nav.elevLoading'));
  } else {
    $('navE').textContent = t('nav.elevLoading');
  }
  if ($('navPct')) $('navPct').textContent = '0%';
  $('navN').textContent = dest0.footText;
  $('navProg').firstChild.style.width = '0%';
}

export function renderDirectNavHud() {
  $('nav').classList.remove('off-trail');
  setNavSlopeUi(null);
  if ($('navPct')) $('navPct').textContent = '';
  if (!me) {
    $('navD').textContent = '…';
    if ($('navDLbl')) $('navDLbl').textContent = t('nav.lblDirect');
    $('navB').textContent = 'GPS…';
    const sunWait = navState.navT.ll ? sunTimes(new Date(), navState.navT.ll.lat, navState.navT.ll.lng) : null;
    if ($('navEta')) $('navEta').innerHTML = renderTrailEtaHtml(null, sunWait, false, navState.navT.ll || null);
    $('navE').textContent = '';
    return;
  }
  const tPt = navState.navT.ll, d = dist(me, tPt), b = bearing(me, tPt), okH = Date.now() - navState.hdgAt < 8000, rel = okH ? b - navState.hdg : b;
  navState.navRot += (((rel - navState.navRot) % 360) + 540) % 360 - 180;
  $('navA').style.transform = 'rotate(' + navState.navRot + 'deg)';
  navState.navLine.setLatLngs([me, tPt]);
  const msDir = (d / 1.1) * 1000, etaDir = new Date(Date.now() + msDir), sunDir = sunTimes(new Date(), me.lat, me.lng);
  const atDirEnd = d < 25;
  $('navD').textContent = atDirEnd ? t('nav.hudArrived') : fmtD(d);
  if ($('navDLbl')) $('navDLbl').textContent = atDirEnd ? '' : t('nav.lblDirect');
  $('navB').innerHTML = formatNavDurationHtml(msDir, atDirEnd, 'trail');
  if ($('navEta')) $('navEta').innerHTML = atDirEnd ? '' : renderTrailEtaHtml(etaDir, sunDir, true, me);
  $('navE').textContent = t('nav.bearingLine', { brg: brg(b) }) + (okH ? '' : t('nav.northUpSuffix'));
  if (atDirEnd && !navState.navT.done) { navState.navT.done = true; playTurnBeep('done'); }
}
