// ViaPeak — Navigation Session Lifecycle: Menu, Marker/Point Pick, Route Follow & Direct Go-To (Level 4)
import { coreState, $, esc, dist, bearing, brg, fmtD, setRotOrig } from '../core/state.js';
import { navState, mkIc, gIsCarNavActive } from './state.js';
import { syncNavMuteUi } from './audio.js';
import { updRotLabel, gSyncSmartLocBtn, applyHdg, compassListen } from './compass-heading.js';
import { gCancelCarNavResume, gSyncCarViewBtn } from './car-nav-ui.js';
import { onNavFollowStart, onNavStopCleanup } from './nav-rz-camera.js';
import { initActiveNavApi } from './active-nav-engine.js';

function getActiveApi() {
  return coreState.activeNavApi || initActiveNavApi();
}

export function navOpen() {
  let h = '<b>Vrati me do…</b>';
  h += '<button onclick="navPick()">Odaberi tačku na karti</button>';
  if (navState.MK.length) {
    h += '<div class="s">Spremljeni markeri:</div>';
    navState.MK.forEach(m => {
      h += '<div class="item" onclick="navMark(\'' + m.id + '\')">' + mkIc(m.cat) + ' <b>' + esc(m.name) + '</b>' +
        (coreState.me ? '<small>' + fmtD(dist(coreState.me, m)) + ' · ' + brg(bearing(coreState.me, m)) + '</small>' : '') + '</div>';
    });
  }
  sheet(h);
}

export function navMark(id) {
  const m = navState.MK.find(x => x.id === id);
  if (m) { sheet(); navTo(L.latLng(m.lat, m.lng), m.name); }
}

export function navPick() {
  sheet();
  navState.pickCb = p => navTo(p, 'Označena tačka');
  coreState.info.textContent = 'Dodirni kartu za cilj navigacije.';
}

export function navFollow(t, opts = null) {
  if (!t || !t.pts || t.pts.length < 2) {
    sheet('<b>Ruta nema dovoljno tačaka za praćenje.</b>');
    return;
  }
  const pf = (t.profile === 'car' || t.profile === 'foot' || t.profile === 'trail') ? t.profile : 'trail';
  const rzApi = coreState.returnZoneApi;
  const keepNavRz = pf !== 'car' && Boolean((opts && opts.keepNavReturnZone) || (rzApi && typeof rzApi.isOverlayActive === 'function' && rzApi.isOverlayActive()));
  if (keepNavRz) navStop({ preserveRz: true });
  else navStop();
  if (typeof gMenuClose === 'function') gMenuClose();
  sheet();
  if (typeof resetTools === 'function') resetTools({ keepNavReturnZone: keepNavRz });
  if (typeof trkHideMap === 'function') trkHideMap();
  coreState.mode = null;
  const ipEl = $('ip');
  if (ipEl) {
    ipEl.classList.remove('open', 'vp-host', 'vp-expanded', 'route-dock', 'rad-panel');
    ipEl.classList.remove('is-anav-open');
    if (ipEl.hasAttribute('style')) ipEl.removeAttribute('style');
  }

  const pts = t.pts.map(p => ({ lat: p.lat, lng: p.lng, alt: p.alt != null ? p.alt : (p.ele != null ? p.ele : null) }));
  const elevations = pts.some(p => p.alt != null && Number.isFinite(Number(p.alt)))
    ? pts.map(p => (p.alt != null && Number.isFinite(Number(p.alt)) ? Number(p.alt) : null))
    : null;
  const plannedDurSec = t.estMs && Number.isFinite(t.estMs) ? Math.round(t.estMs / 1000) : (t.durSec || null);

  const rt = { pts, totalD: 0, hasAlt: Boolean(elevations) };
  navState.navT = {
    ll: L.latLng(pts[pts.length - 1].lat, pts[pts.length - 1].lng),
    name: t.name || 'Ruta',
    prof: pf,
    rt,
    activeNavV2: true
  };
  document.body.classList.add('nav-on');
  document.body.classList.toggle('nav-car', pf === 'car');
  if ($('nav')) $('nav').style.display = 'none';

  const api = getActiveApi();
  api.startRoute({
    pts,
    elevations,
    name: t.name || 'Aktivna ruta',
    profile: pf,
    plannedDurSec
  });
  onNavFollowStart(rt, pf);

  if (typeof syncWakeLock === 'function') syncWakeLock();
  compassListen();
  syncNavMuteUi();
  gSyncCarViewBtn();
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}

export function navFollowRoute() {
  if (!navState.rSegs.length) {
    sheet('<b>Prvo iscrtaj rutu (A → B).</b>');
    return;
  }
  const pts = [];
  navState.rSegs.forEach((s, si) => s.pts.forEach((p, pi) => {
    if (si === 0 || pi > 0) pts.push({ lat: p.lat, lng: p.lng, alt: p.alt != null ? p.alt : null });
  }));
  const estMs = navState.rSegs.reduce((sum, s) => sum + (Number.isFinite(s.durSec) && s.durSec > 0 ? s.durSec * 1000 : 0), 0);
  const rzApi = coreState.returnZoneApi;
  const pf = navState.rtProfVal || 'trail';
  const hadRz = Boolean(rzApi && typeof rzApi.isOverlayActive === 'function' && rzApi.isOverlayActive());
  if (hadRz && pf !== 'car' && typeof rzApi.transferOverlaySource === 'function') {
    rzApi.transferOverlaySource('route', 'nav', { routePts: pts });
  }
  const name = navState.routeDestName || (pf === 'car' ? 'Auto ruta' : 'Planirana ruta');
  navFollow({ name, pts, profile: pf, estMs: estMs > 0 ? estMs : null }, { keepNavReturnZone: hadRz && pf !== 'car' });
}

export function navTo(ll, name, opts = null) {
  if (!ll) return;
  const lat = Number(ll.lat != null ? ll.lat : (Array.isArray(ll) ? ll[0] : NaN));
  const lng = Number(ll.lng != null ? ll.lng : (Array.isArray(ll) ? ll[1] : NaN));
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

  navStop();
  if (typeof gMenuClose === 'function') gMenuClose();
  sheet();
  if (typeof resetTools === 'function') resetTools();
  coreState.mode = null;

  navState.navT = {
    ll: L.latLng(lat, lng),
    name: name || 'Cilj',
    prof: 'trail',
    rt: null,
    activeNavV2: true
  };
  document.body.classList.add('nav-on');
  document.body.classList.remove('nav-car');
  if ($('nav')) $('nav').style.display = 'none';

  const api = getActiveApi();
  api.startGoTo({
    lat,
    lng,
    name: name || 'Ciljna tačka',
    targetAltM: opts && Number.isFinite(opts.targetAltM) ? opts.targetAltM : null
  });

  if (typeof syncWakeLock === 'function') syncWakeLock();
  compassListen();
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}

export function navAskStop() {
  if (!navState.navT) return;
  const api = getActiveApi();
  if (api && api.isActive()) {
    if (api.isSuspended()) api.restoreCard();
    api.handleBack(false);
    return;
  }
  sheet(
    '<b>Prekinuti navigaciju?</b><div class="s">' + esc(navState.navT.name || 'Aktivna navigacija') + '</div>' +
    '<div class="row"><button class="red" onclick="navConfirmStop()">Zaustavi</button><button class="gray" onclick="navCancelStop()">Nastavi</button></div>'
  );
}

export function navConfirmStop() {
  sheet();
  navStop();
  if (typeof gReturnMenu !== 'undefined') gReturnMenu = null;
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}

export function navCancelStop() {
  sheet();
  if (typeof gReturnMenu !== 'undefined' && gReturnMenu) {
    const rm = gReturnMenu;
    gReturnMenu = null;
    if (typeof gStack !== 'undefined') gStack = rm.stack;
    if (typeof gIdx !== 'undefined') gIdx = rm.idx;
    if ($('gMenu')) $('gMenu').classList.add('on');
    if (typeof gMenuRender === 'function') gMenuRender();
  }
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}

export function navStop(opts = null) {
  const preserveRz = Boolean(opts && opts.preserveRz);
  const wasCar = gIsCarNavActive();
  const wasPedNav = Boolean(navState.navT && navState.navT.rt && navState.navT.prof !== 'car');
  gCancelCarNavResume();
  navState.gCarNavEngine = null;
  navState.gCarNavLastSnap = null;
  if (navState.gCarNavRafId) { cancelAnimationFrame(navState.gCarNavRafId); navState.gCarNavRafId = 0; }
  if (navState.hdgRaf) { cancelAnimationFrame(navState.hdgRaf); navState.hdgRaf = 0; navState.hdgTs = 0; }

  const api = coreState.activeNavApi;
  if (api && api.isActive()) api.stop({ fromSession: true });

  navState.navT = null;
  if ($('nav')) { $('nav').style.display = 'none'; $('nav').classList.remove('off-trail', 'nav-approach', 'nav-imminent'); }
  document.body.classList.remove('nav-on', 'nav-car', 'anav-vp-on');
  onNavStopCleanup(wasPedNav, preserveRz);

  for (const k of ['navLine', 'navLineCasing', 'navSnapDot', 'navDot', 'navTrk', 'navTrkCasing']) {
    if (navState[k]) { try { coreState.map.removeLayer(navState[k]); } catch (e) {} navState[k] = null; }
  }
  if (navState.navTrkSegs) {
    navState.navTrkSegs.forEach(s => { try { coreState.map.removeLayer(s.casing); coreState.map.removeLayer(s.line); } catch (e) {} });
    navState.navTrkSegs = null;
  }
  if (wasCar) {
    coreState.mapRot = false; coreState.mapRotDeg = 0; coreState.mapAng = 0; navState.lastCrDeg = 0;
    setRotOrig(0.5);
    if (coreState.map && typeof coreState.map.exitCarNavView === 'function') coreState.map.exitCarNavView(true);
    applyHdg(true);
    updRotLabel();
  }
  gSyncSmartLocBtn();
  gSyncCarViewBtn();
  if (typeof syncWakeLock === 'function') syncWakeLock();
}
