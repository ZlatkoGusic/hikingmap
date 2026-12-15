// ViaPeak — Route planner mutations, profile cycling, waypoint insertion/deletion & route-to-point (Level 3)
import { navState } from './state.js';
import { routeSegAlts } from './route-api.js';
import { routeFitMap, routeDraw, routeInfo } from './route-view.js';

export function rtProfNext(recalc = false) {
  const list = HikeMath.ROUTE_PROFILES;
  const idx = list.findIndex(p => p.id === navState.rtProfVal);
  navState.rtProfVal = list[(idx + 1) % list.length].id;
  try { localStorage.setItem('hike_rtProf', navState.rtProfVal); } catch (e) {}
  if (recalc && navState.rPts.length >= 2) routeRecalcAll();
}

export function setRouteProfile(id, recalc = false) {
  const hit = HikeMath.ROUTE_PROFILES.find(p => p.id === id);
  if (!hit) return navState.rtProfVal;
  navState.rtProfVal = hit.id;
  try { localStorage.setItem('hike_rtProf', navState.rtProfVal); } catch (e) {}
  if (recalc && navState.rPts.length >= 2) routeRecalcAll();
  return navState.rtProfVal;
}

export async function routeRecalcAll() {
  if (navState.busy || navState.rPts.length < 2) return;
  navState.busy = true; navState.rSegs = [];
  if (typeof gSnapAltIdx !== 'undefined') gSnapAltIdx = null;
  if (typeof gSnapRouteOpen !== 'undefined') gSnapRouteOpen = false;
  const pf = navState.rtProfVal, pi = HikeMath.getRouteProfile(pf);
  const wantAlts = HikeMath.shouldOfferRouteAlternatives(navState.rPts.length);
  info.innerHTML = '<i>Preračunavam rutu (' + pi.icon + ' ' + pi.short + ')…</i>';
  for (let i = 1; i < navState.rPts.length; i++) {
    const alts = await routeSegAlts(navState.rPts[i - 1], navState.rPts[i], pf, wantAlts);
    if (!alts || !alts.length) { navState.busy = false; info.textContent = 'Ruta za profil „' + pi.short + '“ nije nađena.'; return; }
    navState.rSegs.push({ pts: alts[0].pts, d: alts[0].d, durSec: alts[0].durSec, ms: alts[0].ms, prof: pf, direct: !!alts[0].direct, turns: alts[0].turns || [], via: alts[0].via || '', alts: wantAlts && alts.length > 1 ? alts : null, altIdx: 0 });
  }
  navState.busy = false; routeDraw(); routeInfo(); setTimeout(routeFitMap, 60);
}

export async function routeAdd(p) {
  if (navState.busy) return;
  navState.routeViaMode = false;
  navState.rPts.push(p);
  if (navState.rPts.length > 2) navState.routeDestName = '';
  if (typeof gSnapRtIdx !== 'undefined') gSnapRtIdx = null;
  if (typeof gSnapAltIdx !== 'undefined') gSnapAltIdx = null;
  if (typeof gSnapRouteOpen !== 'undefined') gSnapRouteOpen = false;
  if (typeof gSnapCool !== 'undefined') gSnapCool = Date.now() + 650;
  const wantAlts = HikeMath.shouldOfferRouteAlternatives(navState.rPts.length);
  if (!wantAlts && navState.rSegs.length > 0) navState.rSegs.forEach(s => { s.alts = null; s.altIdx = 0; });
  routeDraw();
  if (navState.rPts.length < 2) { info.innerHTML = ''; prof.style.display = 'none'; gUpdateCross(); gTickHud(); syncWakeLock(); return; }
  const pf = navState.rtProfVal, pi = HikeMath.getRouteProfile(pf);
  const liveDriveHdg = pf === 'car' && navState.rPts.length === 2 && me && dist(me, navState.rPts[0]) < 35 && meCourse != null && (Date.now() - meCourseAt < 15000) ? meCourse : null;
  navState.busy = true; const myTok = ++token; info.innerHTML = '<i>Tražim rute (' + pi.icon + ' ' + pi.short + ')…</i>';
  const alts = await routeSegAlts(navState.rPts[navState.rPts.length - 2], p, pf, wantAlts, liveDriveHdg); navState.busy = false;
  if (myTok !== token || mode !== 'route' || navState.rPts.length < 2) return;
  if (!alts || !alts.length) { navState.rPts.pop(); routeDraw(); info.textContent = 'Ruta nije nađena.'; return; }
  navState.rSegs.push({ pts: alts[0].pts, d: alts[0].d, durSec: alts[0].durSec, ms: alts[0].ms, prof: pf, direct: !!alts[0].direct, turns: alts[0].turns || [], via: alts[0].via || '', alts: wantAlts && alts.length > 1 ? alts : null, altIdx: 0 });
  routeDraw(); routeInfo(); syncWakeLock();
  setTimeout(routeFitMap, 60);
}

export function routeStartVia() {
  if (navState.busy || navState.rPts.length < 2) return;
  token++;
  mode = 'route';
  locLock = false;
  navState.routeViaMode = true;
  const hadSnap = gSnapRtIdx !== null || gSnapAltIdx !== null || gSnapRouteOpen;
  if (typeof gSnapRtIdx !== 'undefined') gSnapRtIdx = null;
  if (typeof gSnapAltIdx !== 'undefined') gSnapAltIdx = null;
  if (typeof gSnapRouteOpen !== 'undefined') gSnapRouteOpen = false;
  if (typeof gSnapMk !== 'undefined') gSnapMk = null;
  if (typeof gSnapCool !== 'undefined') gSnapCool = Date.now() + 350;
  info.innerHTML = ''; prof.style.display = 'none';
  $('ip').style.display = 'none'; $('ip').classList.remove('route-dock');
  if (hadSnap) routeDraw();
  gUpdateCross(); gTickHud();
}

export async function routeInsertVia(p) {
  if (navState.busy) return;
  if (navState.rPts.length < 2) { navState.routeViaMode = false; return routeAdd(p); }
  const insRes = HikeMath.insertRouteWaypoint(navState.rPts, p, true);
  const prevPts = navState.rPts.slice(), prevSegs = navState.rSegs.slice();
  const ins = insRes.insertedIdx, segIdx = insRes.replaceSegIdx;
  navState.routeViaMode = false;
  navState.rPts = insRes.pts;
  if (typeof gSnapRtIdx !== 'undefined') gSnapRtIdx = null;
  if (typeof gSnapAltIdx !== 'undefined') gSnapAltIdx = null;
  if (typeof gSnapRouteOpen !== 'undefined') gSnapRouteOpen = false;
  if (typeof gSnapCool !== 'undefined') gSnapCool = Date.now() + 650;
  navState.rSegs.forEach(s => { s.alts = null; s.altIdx = 0; });
  routeDraw();
  const pf = navState.rtProfVal, pi = HikeMath.getRouteProfile(pf);
  navState.busy = true; const myTok = ++token; info.innerHTML = '<i>Ubacujem međutačku (' + pi.icon + ' ' + pi.short + ')…</i>';
  const [alts1, alts2] = await Promise.all([
    routeSegAlts(navState.rPts[ins - 1], p, pf, false),
    routeSegAlts(p, navState.rPts[ins + 1], pf, false)
  ]);
  navState.busy = false;
  if (myTok !== token || mode !== 'route' || navState.rPts.length < 2) return;
  if (!alts1 || !alts1.length || !alts2 || !alts2.length) {
    navState.rPts = prevPts; navState.rSegs = prevSegs; routeDraw(); routeInfo();
    const fm = $('rtFootMsg'); if (fm) fm.textContent = 'Međutačka nije mogla biti povezana';
    return;
  }
  const mkSeg = al => ({ pts: al.pts, d: al.d, durSec: al.durSec, ms: al.ms, prof: pf, direct: !!al.direct, turns: al.turns || [], via: al.via || '', alts: null, altIdx: 0 });
  navState.rSegs.splice(segIdx, 1, mkSeg(alts1[0]), mkSeg(alts2[0]));
  routeDraw(); routeInfo(); syncWakeLock();
  setTimeout(routeFitMap, 60);
}

export async function routePtDelYes(idx) {
  sheet();
  if (typeof gSnapRtIdx !== 'undefined') gSnapRtIdx = null;
  if (typeof gSnapAltIdx !== 'undefined') gSnapAltIdx = null;
  if (typeof gSnapRouteOpen !== 'undefined') gSnapRouteOpen = false;
  if (typeof gSnapCool !== 'undefined') gSnapCool = Date.now() + 550;
  if (idx < 0 || idx >= navState.rPts.length) { gUpdateCross(); gTickHud(); return; }
  if (navState.rPts.length === 1) {
    navState.rPts = []; navState.rSegs = []; routeDraw(); info.innerHTML = ''; prof.style.display = 'none';
    $('ip').style.display = 'none'; $('ip').classList.remove('route-dock');
    gUpdateCross(); gTickHud(); return;
  }
  if (idx === navState.rPts.length - 1) {
    navState.rPts.pop(); navState.rSegs.pop(); routeDraw();
    if (navState.rSegs.length) routeInfo(); else { info.innerHTML = ''; prof.style.display = 'none'; $('ip').style.display = 'none'; $('ip').classList.remove('route-dock'); }
    gUpdateCross(); gTickHud(); return;
  }
  if (idx === 0) {
    navState.rPts.shift(); navState.rSegs.shift(); routeDraw();
    if (navState.rSegs.length) routeInfo(); else { info.innerHTML = ''; prof.style.display = 'none'; $('ip').style.display = 'none'; $('ip').classList.remove('route-dock'); }
    gUpdateCross(); gTickHud(); return;
  }
  navState.rPts.splice(idx, 1); navState.rSegs.splice(idx - 1, 2);
  routeDraw();
  const pf = navState.rtProfVal;
  const wantAlts = HikeMath.shouldOfferRouteAlternatives(navState.rPts.length);
  navState.busy = true; const myTok = ++token; info.innerHTML = '<i>Preračunavam dionicu…</i>';
  const alts = await routeSegAlts(navState.rPts[idx - 1], navState.rPts[idx], pf, wantAlts); navState.busy = false;
  if (myTok !== token || mode !== 'route' || navState.rPts.length < 2) return;
  if (alts && alts.length) {
    navState.rSegs.splice(idx - 1, 0, { pts: alts[0].pts, d: alts[0].d, durSec: alts[0].durSec, ms: alts[0].ms, prof: pf, direct: !!alts[0].direct, turns: alts[0].turns || [], via: alts[0].via || '', alts: wantAlts && alts.length > 1 ? alts : null, altIdx: 0 });
    routeDraw(); routeInfo(); setTimeout(routeFitMap, 60);
  } else {
    navState.rPts = navState.rPts.slice(0, idx); navState.rSegs = navState.rSegs.slice(0, Math.max(0, idx - 1));
    routeDraw();
    if (navState.rSegs.length) routeInfo(); else { info.innerHTML = ''; prof.style.display = 'none'; $('ip').style.display = 'none'; $('ip').classList.remove('route-dock'); }
  }
  gUpdateCross(); gTickHud();
}

export async function routeToPoint(pt, name = '', retryMarkId = '') {
  if (!pt || navState.busy) return;
  const destLbl = name || 'Tačka s karte';
  const origRes = HikeMath.resolveRouteOrigin(me, map.getCenter(), pt, 30);
  if (!origRes.origin) {
    navState.gRetryRoutePt = { lat: pt.lat, lng: pt.lng, name: name || '' };
    startWatch();
    sheet(); closeSearch();
    if (typeof gMenuClose === 'function') gMenuClose();
    const retryAct = retryMarkId ? 'routeToMark(\'' + retryMarkId + '\')' : 'routeToPoint(gRetryRoutePt, gRetryRoutePt ? gRetryRoutePt.name : \'\')';
    const dirAct = retryMarkId ? 'navMark(\'' + retryMarkId + '\')' : 'navTo(L.latLng(' + Number(pt.lat) + ',' + Number(pt.lng) + '), \'' + esc(destLbl).replace(/'/g, '&#39;') + '\')';
    info.innerHTML = '<b class="big">🥾 Ruta → ' + esc(destLbl) + '</b><br>Čekam tvoju GPS lokaciju (ili pomjeri kartu na polazište pa pokušaj opet).' +
      '<div class="mkCardAct">' +
        '<button class="mkRoute" onclick="' + retryAct + '">↻ Pokušaj opet</button>' +
        '<button class="mkDir" onclick="' + dirAct + '">🧭 Pravac (zračno)</button>' +
      '</div>';
    return;
  }
  sheet(); closeSearch();
  if (typeof gMenuClose === 'function') gMenuClose();
  setMode('route', true);
  navState.routeDestName = name || '';
  locLock = false; gSnapMk = null; gSnapTrk = null;
  await routeAdd(L.latLng(origRes.origin.lat, origRes.origin.lng));
  await routeAdd(L.latLng(pt.lat, pt.lng));
}
