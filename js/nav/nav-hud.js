// ViaPeak — Navigation HUD renderers: slope, return pointer, turns/lanes, trail ETA, route waiting and direct nav (Level 2)
import { navState } from './state.js';
import { playTurnBeep, turnSvg, laneSvg } from './audio.js';
import { sunTimes, hm } from './scale-sun-sos.js';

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
  dst.textContent = HikeMath.fmtTurnDist(ptr.distM);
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
    dst.textContent = atEnd ? '✓' : 'CILJ';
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
  dst.textContent = HikeMath.fmtTurnDist(nt.distM);
}

export function renderTrailEtaHtml(etaDate, sunObj, hasFix) {
  const sunDisp = HikeMath.buildTrailNavSunDisplay({
    etaMs: etaDate ? etaDate.getTime() : NaN,
    sunsetMs: sunObj && sunObj.ss ? sunObj.ss.getTime() : NaN,
    duskMs: sunObj && sunObj.dusk ? sunObj.dusk.getTime() : NaN,
    hasFix,
    fmtHm: ms => hm(new Date(ms))
  });
  const etaPart = hasFix && etaDate
    ? '<span class="etaAt">Dolazak <b>' + hm(etaDate) + '</b></span>'
    : '<span class="etaAt is-wait">Čekam GPS</span>';
  if (!sunDisp.text) return etaPart;
  const ico = (sunDisp.tone === 'danger' || sunDisp.tone === 'warn') ? '⚠ ' : '☾ ';
  return etaPart + '<span class="navSun tone-' + sunDisp.tone + '">' + ico + sunDisp.text + '</span>';
}

export function renderRouteWaitingHud(rt, pf, estTotalMs) {
  $('nav').classList.remove('off-trail');
  const nt0 = HikeMath.getNextTurn(rt.turns, rt.cumD, 0, rt.totalD, pf);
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
    turnDistText: nt0 ? HikeMath.fmtTurnDist(nt0.distM) : '',
    remDistText: fmtD(rt.totalD)
  });
  $('navD').textContent = dest0.distMain;
  if ($('navDLbl')) $('navDLbl').textContent = dest0.distLbl;
  $('navB').textContent = pf === 'car' ? HikeMath.fmtDurationShort(estTotalMs) : '⏱ ' + HikeMath.fmtDurationShort(estTotalMs);
  if ($('navBLbl')) $('navBLbl').textContent = 'VOŽNJE';
  const sun0 = rt.pts && rt.pts[0] ? sunTimes(new Date(), rt.pts[0].lat, rt.pts[0].lng) : null;
  if ($('navEta')) $('navEta').innerHTML = renderTrailEtaHtml(null, sun0, false);
  if (pf === 'car') {
    if ($('navCarLbl')) $('navCarLbl').textContent = 'DOLAZAK';
    if ($('navCarTime')) { $('navCarTime').textContent = 'Čekam GPS…'; $('navCarTime').classList.add('is-wait'); }
    if ($('navCarWarn')) $('navCarWarn').textContent = '';
  }
  setNavSlopeUi(pf !== 'car' && rt.hasAlt ? HikeMath.calcRouteSlopePct(rt.pts, rt.cumD, 0, 80) : null);
  if (pf === 'car') {
    $('navE').textContent = 'Profil: Auto';
  } else if (rt.hasAlt) {
    const s0 = rt.pts[0] && rt.pts[0].alt != null ? Math.round(rt.pts[0].alt) : null;
    $('navE').innerHTML = (s0 != null ? '<b class="curAlt">' + s0 + 'm</b> · ' : '') + '▲+' + Math.round(rt.remUp[0]) + 'm';
  } else {
    $('navE').textContent = 'Računam visine…';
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
    if ($('navDLbl')) $('navDLbl').textContent = 'ZRAČNO';
    $('navB').textContent = 'GPS…';
    const sunWait = navState.navT.ll ? sunTimes(new Date(), navState.navT.ll.lat, navState.navT.ll.lng) : null;
    if ($('navEta')) $('navEta').innerHTML = renderTrailEtaHtml(null, sunWait, false);
    $('navE').textContent = '';
    return;
  }
  const t = navState.navT.ll, d = dist(me, t), b = bearing(me, t), okH = Date.now() - navState.hdgAt < 8000, rel = okH ? b - navState.hdg : b;
  navState.navRot += (((rel - navState.navRot) % 360) + 540) % 360 - 180;
  $('navA').style.transform = 'rotate(' + navState.navRot + 'deg)';
  navState.navLine.setLatLngs([me, t]);
  const msDir = (d / 1.1) * 1000, etaDir = new Date(Date.now() + msDir), sunDir = sunTimes(new Date(), me.lat, me.lng);
  const atDirEnd = d < 25;
  $('navD').textContent = atDirEnd ? 'Stigao si!' : fmtD(d);
  if ($('navDLbl')) $('navDLbl').textContent = atDirEnd ? '' : 'ZRAČNO';
  $('navB').textContent = atDirEnd ? '✓ Gotovo' : '⏱ ' + HikeMath.fmtDurationShort(msDir);
  if ($('navEta')) $('navEta').innerHTML = atDirEnd ? '' : renderTrailEtaHtml(etaDir, sunDir, true);
  $('navE').textContent = 'Azimut ' + brg(b) + (okH ? '' : ' · sjever gore');
  if (atDirEnd && !navState.navT.done) { navState.navT.done = true; playTurnBeep('done'); }
}
