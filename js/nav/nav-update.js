// ViaPeak — Navigation HUD update loop and asynchronous off-trail rerouting (Level 3)
import { navState } from './state.js';
import { t, getLang } from '../core/i18n.js';
import { calTick, playTurnBeep } from './audio.js';
import { sunTimes, hm } from './scale-sun-sos.js';
import { routeSegAlts } from './route-api.js';
import { navRenderAhead, prepRouteNav, snapToRoute } from './nav-core.js';
import {
  NAV_ICO,
  formatNavDurationHtml,
  setNavSlopeUi,
  renderReturnPointerUi,
  renderTurnUi,
  renderTrailEtaHtml,
  renderRouteWaitingHud,
  renderDirectNavHud
} from './nav-hud.js';
import { updatePedestrianCourseUp, getNavAlertPillModel } from './nav-rz-camera.js';

let rerouteCtrl = null;

export function navAbortReroute() {
  if (!rerouteCtrl) return;
  const c = rerouteCtrl; rerouteCtrl = null;
  try { c.abort(); } catch (e) {}
}

export async function navTryReroute(curNav, pos, snap) {
  if (!curNav || !curNav.rt || curNav.rerouting || !pos) return;
  const tgt = HikeMath.pickRerouteTarget(curNav.rt, snap, curNav.prof);
  if (!tgt || !tgt.target) return;
  curNav.rerouting = true;
  curNav.lastRerouteT = Date.now();
  curNav.lastReroutePos = { lat: pos.lat, lng: pos.lng };
  const seq = ++curNav.rerouteSeq;
  navAbortReroute();
  const myCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  rerouteCtrl = myCtrl;
  $('nav').classList.add('rerouting');
  $('navN').textContent = tgt.mode === 'rejoin' ? t('nav.rerouteRejoin') : t('nav.rerouteNew');
  try {
    const spd = typeof lastGpsSpeedMps !== 'undefined' ? lastGpsSpeedMps : null;
    const curHdg = curNav.prof === 'car' ? HikeMath.selectCarRerouteHeading({ courseDeg: meCourse, courseAgeMs: Date.now() - meCourseAt, speedMps: spd, accuracyM: navState.meAcc }) : null;
    const isCar = curNav.prof === 'car';
    const alts = await routeSegAlts(pos, tgt.target, curNav.prof, false, curHdg, { signal: myCtrl ? myCtrl.signal : null, hardTimeoutMs: isCar ? 8500 : 6500, hedged: true, hedgeDelayMs: isCar ? 3800 : 2200 });
    if (navState.navT !== curNav || curNav.rerouteSeq !== seq || (myCtrl && myCtrl.signal.aborted)) return;
    const seg = alts && alts[0];
    if (!seg || seg.direct || !seg.pts || seg.pts.length < 2) return;
    const oldTotalD = curNav.rt.totalD || 0;
    const spliced = HikeMath.spliceRerouteTail(seg, curNav.rt, tgt.rejoinIdx, tgt.mode);
    if (!spliced.pts || spliced.pts.length < 2) return;
    const newRt = prepRouteNav({ pts: spliced.pts, turns: spliced.turns });
    curNav.rt = newRt;
    if (curNav.prof === 'car') {
      if (tgt.mode === 'to-dest') curNav.estMs = seg.ms || null;
      else if (curNav.estMs && oldTotalD > 0) {
        const tailFrac = Math.max(0, (oldTotalD - (snap ? snap.doneD : 0)) / oldTotalD);
        curNav.estMs = (seg.ms || 0) + curNav.estMs * tailFrac;
      }
    }
    curNav.idx = 0; curNav.lastProg = 0; curNav.wrongWaySince = 0; curNav.lastSnap = null; curNav.lastMeKey = ''; curNav.lastTxtT = 0;
    if (curNav.prof === 'car') { navState.gCarNavLastSnap = null; if (navState.gCarNavEngine) navState.gCarNavEngine.snapped = false; }
    curNav.offSince = 0; curNav.beepPreIdx = -1; curNav.beepNowIdx = -1;
    navRenderAhead(newRt, null, curNav.prof);
    if (curNav.prof !== 'car' && !newRt.hasAlt && navigator.onLine) {
      const n = Math.min(100, newRt.pts.length), S = [], idxs = [];
      for (let i = 0; i < n; i++) { const k = Math.round(i * (newRt.pts.length - 1) / Math.max(1, n - 1)); idxs.push(k); S.push(newRt.pts[k]); }
      safeElev(S).then(el => {
        if (!el || navState.navT !== curNav || curNav.rt !== newRt) return;
        idxs.forEach((k, i) => { newRt.pts[k].alt = el[i]; });
        for (let i = 0; i < idxs.length - 1; i++) {
          const a = idxs[i], b = idxs[i + 1];
          for (let k = a + 1; k < b; k++) newRt.pts[k].alt = el[i] + ((k - a) / (b - a)) * (el[i + 1] - el[i]);
        }
        const up = prepRouteNav({ pts: newRt.pts, turns: newRt.turns });
        newRt.remUp = up.remUp; newRt.remDn = up.remDn; newRt.hasAlt = true; curNav.lastSnap = null; curNav.lastTxtT = 0;
        navRenderAhead(newRt, null, curNav.prof);
        navUpdate();
      });
    }
    if (navState.navSoundOn) calTick(true);
  } catch (e) {} finally {
    if (rerouteCtrl === myCtrl) rerouteCtrl = null;
    if (navState.navT === curNav && curNav.rerouteSeq === seq) {
      curNav.rerouting = false;
      $('nav').classList.remove('rerouting');
      navUpdate();
      if (typeof gTickHud === 'function') gTickHud();
    }
  }
}

export function navUpdate() {
  if (!navState.navT) return;
  if (navState.navT.rt) {
    const rt = navState.navT.rt, pf = navState.navT.prof || 'trail', lang = getLang();
    const estTotalMs = pf === 'car' && navState.navT.estMs ? navState.navT.estMs : HikeMath.calcRouteEtaMs({ distanceM: rt.totalD, ascentM: rt.remUp[0] || 0, profile: pf });
    if (!me) {
      renderRouteWaitingHud(rt, pf, estTotalMs);
      return;
    }
    const meKey = me.lat.toFixed(6) + ',' + me.lng.toFixed(6) + '|' + (Number.isFinite(navState.meAlt) ? Math.round(navState.meAlt) : '');
    const nowMs = Date.now(), meMoved = !navState.navT.lastSnap || meKey !== navState.navT.lastMeKey;
    const accNow = Number.isFinite(navState.meAcc) && navState.meAcc > 0 ? navState.meAcc : null;
    const spdNow = typeof lastGpsSpeedMps !== 'undefined' && Number.isFinite(lastGpsSpeedMps) ? lastGpsSpeedMps : null;
    const hdgNow = typeof meCourse !== 'undefined' && meCourse != null && (nowMs - meCourseAt < 10000) ? meCourse : null;
    const offLim = accNow != null && accNow > 32 ? Math.max(40, Math.min(250, accNow * 1.25)) : 40;
    let s = navState.navT.lastSnap;
    const buildRichSnap = (base) => {
      const pts = rt.pts, n = pts.length, aA = pts[base.idx] ? pts[base.idx].alt : null;
      const bA = base.idx + 1 < n && pts[base.idx + 1] ? pts[base.idx + 1].alt : aA;
      const routeAlt = aA != null && bA != null ? aA + base.t * (bA - aA) : (aA != null ? aA : bA);
      const rUp = base.idx + 1 < n ? rt.remUp[base.idx] + base.t * (rt.remUp[base.idx + 1] - rt.remUp[base.idx]) : 0;
      const rDn = base.idx + 1 < n ? rt.remDn[base.idx] + base.t * (rt.remDn[base.idx + 1] - rt.remDn[base.idx]) : 0;
      let aim = pts[n - 1], targetD = base.doneD + 40;
      for (let i = base.idx + 1; i < n; i++) { if (rt.cumD[i] >= targetD) { aim = pts[i]; break; } }
      return { ...base, routeAlt, rUp: Math.max(0, rUp), rDn: Math.max(0, rDn), aim };
    };
    if (meMoved) {
      const prevProg = navState.navT.lastProg || 0;
      const mono = HikeMath.snapRouteMonotonic(rt.pts, rt.cumD, me.lat, me.lng, prevProg, spdNow, hdgNow);
      if (pf === 'car' && navState.gCarNavLastSnap) {
        const cs = navState.gCarNavLastSnap;
        const csPt = cs.pt || cs.displayPos;
        const csFar = !csPt || dist(me, csPt) > Math.max(45, (mono ? mono.d : 0) + 25);
        const csBack = cs.doneD < prevProg - 45 && mono && mono.doneD >= prevProg - 45 && mono.d <= 45;
        s = buildRichSnap(mono && (csBack || csFar) ? mono : cs);
      } else {
        s = mono ? buildRichSnap(mono) : snapToRoute(me, rt, navState.navT.idx);
      }
      if (s.d <= 45) navState.navT.lastProg = Math.max(prevProg, s.doneD);
      navState.navT.idx = s.idx; navState.navT.lastSnap = s; navState.navT.lastMeKey = meKey;
      const weakOffSuppress = accNow != null && accNow > 150 && s.d <= accNow * 1.3;
      const endPtM = rt.pts[rt.pts.length - 1], dEndM = dist(me, endPtM);
      const pctM = rt.totalD > 0 ? Math.min(100, Math.round(s.doneD / rt.totalD * 100)) : 0;
      const arrPre = HikeMath.evaluateNavArrival({ prof: pf, remD: s.remD, distToRoute: s.d, distToDest: dEndM, distToRouteEnd: dEndM, totalDist: rt.totalD, pct: pctM, speedMps: spdNow, wasDone: !!navState.navT.done });
      const showOffLine = (weakOffSuppress || arrPre.suppressOffRoute) ? false : (pf === 'car' ? (s.offRoute || s.d > offLim) : (s.d > 15));
      const offTgt = (pf !== 'car' && HikeMath.pickTrailReturnTarget(me, s)) || s.pt;
      const offPts = showOffLine ? [me, offTgt] : [];
      if (navState.navLineCasing) navState.navLineCasing.setLatLngs(offPts);
      navState.navLine.setLatLngs(offPts);
      if (navState.navSnapDot) {
        if (offPts.length) { navState.navSnapDot.setLatLng(offTgt); if (!map.hasLayer(navState.navSnapDot)) navState.navSnapDot.addTo(map); }
        else if (map.hasLayer(navState.navSnapDot)) map.removeLayer(navState.navSnapDot);
      }
      navRenderAhead(rt, s, pf);
      if (pf !== 'car') updatePedestrianCourseUp(rt, s);
    }
    const pct = rt.totalD > 0 ? Math.min(100, Math.round(s.doneD / rt.totalD * 100)) : 0;
    if (!meMoved && nowMs - navState.navT.lastTxtT < 900 && navState.navT.startT != null) return;
    navState.navT.lastTxtT = nowMs;
    $('navProg').firstChild.style.width = pct + '%';
    const endPt = rt.pts[rt.pts.length - 1], dEnd = dist(me, endPt);
    const arrRes = HikeMath.evaluateNavArrival({ prof: pf, remD: s.remD, distToRoute: s.d, distToDest: dEnd, distToRouteEnd: dEnd, totalDist: rt.totalD, pct, speedMps: spdNow, wasDone: !!navState.navT.done });
    const atEnd = arrRes.arrived;
    const nt = HikeMath.getNextTurn(rt.turns, rt.cumD, s.doneD, rt.totalD, pf, lang);
    navState.navT.lastTurn = nt;
    const retTgt = (pf !== 'car' && HikeMath.pickTrailReturnTarget(me, s)) || s.pt;
    const retPtr = HikeMath.getTrailReturnPointer({ navProfile: pf, atEnd, offDistM: s.d, redLineThresholdM: 15, bearingToTrailDeg: bearing(me, retTgt), headingDeg: navState.hdg, headingFresh: Date.now() - navState.hdgAt < 8000, prevRotDeg: navState.navT.retRot || 0 });
    if (retPtr.active) { navState.navT.retRot = retPtr.rotDeg; renderReturnPointerUi(retPtr); }
    else renderTurnUi(nt, atEnd, s.doneD);
    const isFin = !nt || nt.type === 'finish';
    const destTxt = HikeMath.buildNavDestinationTexts({
      atEnd, isFinishTurn: isFin, hasFix: true, routeName: navState.navT.name,
      turnLabel: nt && nt.idx >= 0 ? nt.label : '', turnName: nt && nt.idx >= 0 ? nt.name : '',
      turnDistText: nt ? HikeMath.fmtTurnDist(nt.distM, lang) : '', remDistText: fmtD(s.remD), profile: pf, lang
    });
    $('navD').textContent = destTxt.distMain;
    if ($('navDLbl')) $('navDLbl').textContent = destTxt.distLbl;
    if (navState.navT.startT == null) { navState.navT.startT = nowMs; navState.navT.startDone = s.doneD; navState.navT.startRemUp = s.rUp; }
    let ms = pf === 'car'
      ? (navState.navT.estMs && rt.totalD > 0 ? navState.navT.estMs * (s.remD / rt.totalD) : HikeMath.calcRouteEtaMs({ distanceM: s.remD, profile: 'car' }))
      : HikeMath.calcRouteEtaMs({ distanceM: s.remD, ascentM: s.rUp, profile: pf });
    if (pf !== 'car') {
      const elT = nowMs - navState.navT.startT, walked = s.doneD - navState.navT.startDone, walkedUp = Math.max(0, (navState.navT.startRemUp || 0) - s.rUp);
      if (elT > 180000 && walked > 200) {
        const exp = HikeMath.calcRouteEtaMs({ distanceM: walked, ascentM: walkedUp, profile: pf });
        const paceF = Math.max(0.65, Math.min(1.75, elT / Math.max(1, exp)));
        ms = ms * (0.5 + 0.5 * paceF);
      }
    }
    const now = new Date(), eta = new Date(now.getTime() + ms), sun = sunTimes(now, me.lat, me.lng);
    $('navB').innerHTML = formatNavDurationHtml(ms, atEnd, pf);
    if ($('navBLbl')) $('navBLbl').textContent = atEnd ? t('nav.lblStatus') : t('nav.lblDrive');
    if ($('navEta')) $('navEta').innerHTML = atEnd ? '' : renderTrailEtaHtml(eta, sun, true, me);
    if (pf === 'car') {
      if ($('navCarLbl')) $('navCarLbl').textContent = t('nav.lblEta');
      if ($('navCarTime')) {
        $('navCarTime').textContent = atEnd ? hm(now) : hm(eta);
        $('navCarTime').classList.remove('is-wait');
      }
      if ($('navCarWarn')) {
        const carAlert = !atEnd ? getNavAlertPillModel({ etaDate: eta, sunObj: sun, hasFix: true, refPt: me, profile: 'car', lang }) : null;
        $('navCarWarn').textContent = carAlert && carAlert.text ? carAlert.text : '';
      }
    }
    const slope = pf !== 'car' && rt.hasAlt && !atEnd ? HikeMath.calcRouteSlopePct(rt.pts, rt.cumD, s.doneD, 80) : null;
    setNavSlopeUi(slope);
    const curEl = Number.isFinite(navState.meAlt) ? Math.round(navState.meAlt) : (Number.isFinite(s.routeAlt) ? Math.round(s.routeAlt) : null);
    if (pf === 'car') {
      const elevParts = [];
      if (curEl != null) elevParts.push(curEl + ' m');
      elevParts.push(t('nav.modeCar'));
      $('navE').textContent = elevParts.join(' · ');
    } else {
      $('navE').innerHTML = curEl != null ? '<b class="curAlt">' + curEl + ' m</b>' : (rt.hasAlt ? '' : esc(t('nav.elevLoading')));
    }
    if ($('navPct')) $('navPct').textContent = pct + '%';
    const weakOffSuppress = accNow != null && accNow > 150 && s.d <= accNow * 1.3;
    const isOff = (weakOffSuppress || arrRes.suppressOffRoute) ? false : (s.d > offLim);
    if (!isOff) {
      if (navState.navT.wasOff && !arrRes.suppressOffRoute) { navState.navT.lastOffAlert = 0; playTurnBeep('back'); }
      navState.navT.wasOff = false; navState.navT.offSince = 0;
      const hdgDelta = (hdgNow != null && s.segBearing != null) ? Math.abs(HikeMath.shortestAngleDelta(hdgNow, s.segBearing)) : (s.hdgDelta != null ? s.hdgDelta : null);
      const ww = HikeMath.shouldTriggerWrongWayReroute({ prof: pf, hdgDelta, speedMps: spdNow, accM: accNow, distToRoute: s.d, wrongWayMs: navState.navT.wrongWaySince ? (nowMs - navState.navT.wrongWaySince) : 0, sinceLastRerouteMs: navState.navT.lastRerouteT ? (nowMs - navState.navT.lastRerouteT) : Infinity, atEnd });
      if (ww.wrongWay) { if (!navState.navT.wrongWaySince) navState.navT.wrongWaySince = nowMs; }
      else navState.navT.wrongWaySince = 0;
      if (ww.trigger && !navState.navT.noReroute && !navState.navT.rerouting && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        navTryReroute(navState.navT, me, s);
      }
    } else {
      navState.navT.wasOff = true; navState.navT.wrongWaySince = 0;
      if (!navState.navT.offSince) navState.navT.offSince = nowMs;
    }
    if (isOff) {
      $('nav').classList.add('off-trail');
      const movedSinceRe = navState.navT.lastReroutePos ? dist(me, navState.navT.lastReroutePos) : Infinity;
      if (!navState.navT.noReroute && HikeMath.shouldTriggerReroute({
        isRouteNav: true,
        isOnline: typeof navigator === 'undefined' || navigator.onLine !== false,
        inFlight: navState.navT.rerouting,
        atEnd,
        offTrailDistM: s.d,
        offTrailSinceMs: navState.navT.offSince,
        nowMs,
        lastRerouteMs: navState.navT.lastRerouteT,
        lastRerouteDistFromPosM: movedSinceRe,
        accuracyM: navState.meAcc,
        inRoundabout: !!(nt && nt.type === 'roundabout' && nt.distM <= 35),
        profile: pf
      })) {
        navTryReroute(navState.navT, me, s);
      }
      if (navState.navT.rerouting) {
        $('nav').classList.add('rerouting');
        $('navN').textContent = t('nav.rerouteNew');
      } else {
        $('nav').classList.remove('rerouting');
        $('navN').innerHTML = '<span class="navFootIco">' + NAV_ICO.warn + '<span>' + esc(t('nav.hudOffRouteFull', { dist: fmtD(s.d), brg: brg(bearing(me, retTgt)) })) + '</span></span>';
      }
      if (nowMs - (navState.navT.lastOffAlert || 0) > 25000) {
        navState.navT.lastOffAlert = nowMs;
        playTurnBeep('off');
      }
    } else {
      $('nav').classList.remove('off-trail', 'rerouting');
      if (atEnd) {
        $('navN').textContent = destTxt.footText;
      } else if (retPtr.active) {
        $('navN').textContent = t('nav.returnToTrail', { dist: fmtD(s.d), brg: brg(retPtr.bearingDeg) });
      } else if (nt.idx >= 0 && !isFin) {
        $('navN').textContent = destTxt.footText;
        if (nt.urgency === 'imminent' && navState.navT.beepNowIdx < nt.idx) {
          navState.navT.beepNowIdx = nt.idx;
          navState.navT.beepPreIdx = Math.max(navState.navT.beepPreIdx, nt.idx);
          playTurnBeep('now');
        } else if (nt.urgency === 'approach' && navState.navT.beepPreIdx < nt.idx) {
          navState.navT.beepPreIdx = nt.idx;
          playTurnBeep('pre');
        }
      } else {
        $('navN').textContent = destTxt.footText;
      }
    }
    if (atEnd && !navState.navT.done) { navState.navT.done = true; playTurnBeep('done'); }
    return;
  }
  renderDirectNavHud();
}
