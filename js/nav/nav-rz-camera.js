// ViaPeak — Active Navigation Layout Observer (--vp-nav-h), Return Zone Toggle & Pedestrian Course-Up (Level 2)
import { coreState, $, rad, setRotOrig, markAutoZoom } from '../core/state.js';
import { t, getLang } from '../core/i18n.js';
import { navState } from './state.js';
import { updRotLabel, gSyncSmartLocBtn, applyHdg, setHdg } from './compass-heading.js';
import { updScale, sunTimes, hm } from './scale-sun-sos.js';

let navRzBound = false;
let navRzSubBound = false;
let navResizeObs = null;
let lastEtaCtx = { etaDate: null, sunObj: null, hasFix: false, refPt: null };

const rzApi = () => coreState.returnZoneApi;
const escHtml = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const svgIco = (inner, sw = '2.2') => '<svg class="navIco" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + sw + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';
const ALERT_ICO = {
  bolt: svgIco('<path d="M13 2 4 14h7l-1 8 10-12h-7l0-8Z"/>'),
  turn: svgIco('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  sunrise: svgIco('<path d="M12 2v4"/><path d="m4.9 10.9 1.4 1.4"/><path d="M2 18h20"/><path d="m19.1 10.9-1.4 1.4"/><path d="M7 18a5 5 0 0 1 10 0"/>'),
  warn: svgIco('<path d="M12 3 2.5 20h19L12 3Z"/><path d="M12 9.5v4.5"/><path d="M12 17h.01"/>'),
  check: svgIco('<path d="M5 12.5 9.8 17.2 19 8"/>', '2.5'),
  clock: svgIco('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>')
};

export function isPedestrianRouteNav() {
  return Boolean(navState.navT && navState.navT.rt && navState.navT.prof !== 'car');
}

export function syncNavHeightVar() {
  if (typeof document === 'undefined' || !document.documentElement) return 0;
  const navEl = $('nav');
  if (!navEl || navEl.style.display === 'none' || !document.body.classList.contains('nav-on')) {
    document.documentElement.style.setProperty('--vp-nav-h', '0px');
    return 0;
  }
  const rect = navEl.getBoundingClientRect();
  if (!rect || rect.height <= 0) return 0;
  const bottomPx = Math.ceil(rect.height + (navEl.offsetTop > 0 ? navEl.offsetTop : 6));
  document.documentElement.style.setProperty('--vp-nav-h', bottomPx + 'px');
  return bottomPx;
}

export function getPedestrianNavPadding() {
  const navH = syncNavHeightVar() || 156;
  const isTouch = typeof document !== 'undefined' && document.body && document.body.classList.contains('g-touch');
  const botRect = isTouch && $('gTouchBar') ? $('gTouchBar').getBoundingClientRect() : null;
  const botH = botRect && botRect.height > 0 ? Math.ceil(botRect.height + 12) : (isTouch ? 60 : 0);
  const mapSz = coreState.map && typeof coreState.map.getSize === 'function' ? coreState.map.getSize() : null;
  const canH = (mapSz && mapSz.y > 0) ? mapSz.y : ((typeof innerHeight !== 'undefined' && innerHeight) || 664);
  if (typeof HikeMath !== 'undefined' && typeof HikeMath.computeNavLookAheadPadding === 'function') {
    return HikeMath.computeNavLookAheadPadding({ navHeightPx: navH, bottomBarHeightPx: botH, canvasHeightPx: canH });
  }
  const freeH = Math.max(0, canH - navH - botH);
  return { top: Math.min(Math.round(canH * 0.42), navH + Math.round(freeH * 0.28)), bottom: botH + 16, left: 0, right: 0 };
}

export function getNavSolarContext(refPt = null, nowDate = new Date(), sunTodayOverride = null) {
  const pt = refPt || coreState.me || (navState.navT && navState.navT.rt && navState.navT.rt.pts && navState.navT.rt.pts[0]) || (navState.navT && navState.navT.ll) || null;
  const nowMs = nowDate.getTime();
  const sunToday = sunTodayOverride || (pt ? sunTimes(nowDate, pt.lat, pt.lng) : null);
  const sunTomorrow = pt ? sunTimes(new Date(nowMs + 86400000), pt.lat, pt.lng) : null;
  const todayCivilDawnMs = sunToday && sunToday.dawn ? sunToday.dawn.getTime() : NaN;
  const todayCivilDuskMs = sunToday && sunToday.dusk ? sunToday.dusk.getTime() : NaN;
  const sunsetMs = sunToday && sunToday.ss ? sunToday.ss.getTime() : NaN;
  const tomorrowCivilDawnMs = sunTomorrow && sunTomorrow.dawn ? sunTomorrow.dawn.getTime() : NaN;
  const isDarkNow = Boolean(typeof HikeMath !== 'undefined' && HikeMath.isSolarDarkNow && HikeMath.isSolarDarkNow(nowMs, todayCivilDawnMs, todayCivilDuskMs));
  return { pt, nowMs, todayCivilDawnMs, todayCivilDuskMs, sunsetMs, tomorrowCivilDawnMs, isDarkNow };
}

export function getNavAlertPillModel(opts = {}) {
  const solar = getNavSolarContext(opts.refPt || null, new Date(), opts.sunObj || null);
  const api = rzApi();
  const profile = opts.profile || (navState.navT && navState.navT.prof) || 'trail';
  const sum = opts.rzSummaryOverride || (api && typeof api.getOverlaySummary === 'function' ? api.getOverlaySummary() : null);
  const fullSnap = api && typeof api.getState === 'function' ? api.getState() : null;
  const wxSnap = api && typeof api.getWeatherSnapshot === 'function' ? api.getWeatherSnapshot() : null;
  let stormActive = false, stormMs = NaN;
  if (wxSnap && wxSnap.raw && solar.pt && typeof HikeMath !== 'undefined' && typeof HikeMath.evaluateStormCutoff === 'function') {
    const etaMs = opts.etaDate && Number.isFinite(opts.etaDate.getTime()) ? opts.etaDate.getTime() : NaN;
    const horizonMs = Number.isFinite(etaMs) ? Math.max(etaMs, solar.nowMs + 6 * 3600000) : (solar.nowMs + 6 * 3600000);
    const storm = HikeMath.evaluateStormCutoff(wxSnap, solar.pt.lat, solar.pt.lng, solar.nowMs, horizonMs);
    if (storm && storm.triggered) { stormActive = true; stormMs = storm.stormMs; }
  }
  if (typeof HikeMath === 'undefined' || typeof HikeMath.resolveNavAlertPill !== 'function') return null;
  const ta = fullSnap && fullSnap.turnaround ? fullSnap.turnaround : null;
  const dec = fullSnap && fullSnap.decision ? fullSnap.decision : null;
  const cut = fullSnap && fullSnap.cutoff ? fullSnap.cutoff : null;
  return HikeMath.resolveNavAlertPill({
    nowMs: solar.nowMs, etaMs: opts.etaDate ? opts.etaDate.getTime() : NaN, hasFix: opts.hasFix !== false, profile,
    todayCivilDawnMs: solar.todayCivilDawnMs, todayCivilDuskMs: solar.todayCivilDuskMs, sunsetMs: solar.sunsetMs, tomorrowCivilDawnMs: solar.tomorrowCivilDawnMs,
    stormActive, stormMs, rzActive: Boolean(profile !== 'car' && sum && sum.active),
    rzStatus: (sum && sum.status) || (dec && dec.status) || 'safe', rzAllSafe: Boolean(ta && ta.allSafe),
    rzTurnaroundMs: ta && Number.isFinite(ta.turnAtMs) ? ta.turnAtMs : NaN,
    rzDecisionMin: dec && Number.isFinite(dec.decisionMin) ? dec.decisionMin : NaN,
    rzBudgetMin: cut && Number.isFinite(cut.budgetMin) ? cut.budgetMin : NaN,
    rzPillText: sum && sum.pillText ? sum.pillText : '', fmtHm: (ms) => hm(new Date(ms)), lang: opts.lang || getLang()
  });
}

export function renderNavAlertPillHtml(pill) {
  if (!pill || !pill.text) return '';
  const ico = ALERT_ICO[pill.icon] || '';
  return '<span class="navAlert tone-' + escHtml(pill.tone || 'info') + '" data-vp-nav-alert="1" data-alert-kind="' + escHtml(pill.kind || 'info') + '">' + ico + '<span>' + escHtml(pill.text) + '</span></span>';
}

export function rememberNavEtaContext(etaDate, sunObj, hasFix, refPt = null) {
  lastEtaCtx = { etaDate: etaDate || null, sunObj: sunObj || null, hasFix: Boolean(hasFix), refPt: refPt || null };
}

export function syncNavRzBtnVisibility(refPt = null, sumOverride = null) {
  const btn = $('navRzBtn');
  const pedNav = isPedestrianRouteNav();
  const api = rzApi();
  const sum = sumOverride || (api && typeof api.getOverlaySummary === 'function' ? api.getOverlaySummary() : null);
  const solar = getNavSolarContext(refPt);
  let on = Boolean(pedNav && sum && sum.active);
  if (pedNav && solar.isDarkNow && on && api && typeof api.stopOverlayOnly === 'function') { api.stopOverlayOnly('nav'); on = false; }
  const showBtn = Boolean(pedNav && !solar.isDarkNow);
  if (btn) {
    btn.classList.toggle('hide', !showBtn);
    btn.classList.toggle('is-on', showBtn && on);
    btn.setAttribute('aria-pressed', showBtn && on ? 'true' : 'false');
    if (!showBtn) btn.classList.remove('gFocus');
  }
  return { showBtn, on, sum, solar };
}

export function syncNavRzUi(sumOverride = null) {
  const st = syncNavRzBtnVisibility(lastEtaCtx.refPt, sumOverride);
  const etaEl = $('navEta');
  if (etaEl && navState.navT && navState.navT.prof !== 'car') {
    const pill = getNavAlertPillModel({
      etaDate: lastEtaCtx.etaDate, sunObj: lastEtaCtx.sunObj, hasFix: lastEtaCtx.hasFix,
      refPt: lastEtaCtx.refPt, profile: navState.navT.prof || 'trail', rzSummaryOverride: st.sum
    });
    const html = renderNavAlertPillHtml(pill);
    const prev = etaEl.querySelector('[data-vp-nav-alert="1"]');
    if (html) { if (prev) prev.outerHTML = html; else etaEl.insertAdjacentHTML('beforeend', html); }
    else if (prev) prev.remove();
  }
  syncNavHeightVar();
}

function ensureNavRzSub() {
  const api = rzApi();
  if (navRzSubBound || !api || typeof api.subscribeOverlay !== 'function') return;
  navRzSubBound = true;
  api.subscribeOverlay((sum) => { if (navState.navT) syncNavRzUi(sum); });
}

function computePedestrianTargetBearing(rt, refPos = null, snap = null) {
  const spd = coreState.lastGpsSpeedMps;
  const moving = spd != null && Number.isFinite(spd) && spd >= 0.8;
  const freshCourse = coreState.meCourse != null && Number.isFinite(coreState.meCourse) && (Date.now() - coreState.meCourseAt < 10000);
  if (moving && freshCourse) return coreState.meCourse;
  if (moving && snap && snap.pt && snap.aim && typeof globalThis.bearing === 'function') {
    const dAim = typeof globalThis.dist === 'function' ? globalThis.dist(snap.pt, snap.aim) : 20;
    if (dAim >= 5) return globalThis.bearing(snap.pt, snap.aim);
  }
  if (rt && Array.isArray(rt.pts) && rt.pts.length >= 2 && typeof HikeMath !== 'undefined' && typeof HikeMath.computeInitialRouteBearing === 'function') {
    const brg = HikeMath.computeInitialRouteBearing(rt.pts, refPos || coreState.me, 50, 100);
    if (brg != null && Number.isFinite(brg)) return brg;
  }
  return null;
}

function applyCourseUpCamera(rt, brg, animate = true) {
  if (navState.hdgRaf) { cancelAnimationFrame(navState.hdgRaf); navState.hdgRaf = 0; navState.hdgTs = 0; }
  const b = brg != null && Number.isFinite(brg) ? brg : 0;
  navState.gpsMode = true;
  navState.rawHdg = navState.hdg = navState.hdgTgt = navState.rot = b;
  navState.hdgAt = Date.now();
  coreState.mapRot = true;
  coreState.mapRotDeg = -b;
  coreState.mapAng = rad(-b);
  coreState.locLock = true;
  setRotOrig(0.68);
  const pad = getPedestrianNavPadding();
  const focusPt = coreState.me || (rt && rt.pts && rt.pts[0]);
  if (focusPt && coreState.map && typeof coreState.map.setView === 'function') {
    const curZ = coreState.map.getZoom();
    const maxZ = typeof coreState.map.getMaxZoom === 'function' ? coreState.map.getMaxZoom() : 19;
    const sz = typeof coreState.map.getSize === 'function' ? coreState.map.getSize() : null;
    const vpMin = sz && sz.x > 0 && sz.y > 0 ? Math.min(sz.x, sz.y) : 390;
    const tz = (typeof HikeMath !== 'undefined' && typeof HikeMath.computeSmartLocateZoom === 'function')
      ? HikeMath.computeSmartLocateZoom({ accuracyM: navState.meAcc, latDeg: focusPt.lat, viewportMinPx: vpMin, currentZoom: curZ, maxZoom: maxZ })
      : Math.min(maxZ, Math.max(curZ, 17));
    markAutoZoom(650);
    coreState.map.setView(focusPt, tz, { bearing: b, padding: pad, animate });
  }
  applyHdg(true);
  updRotLabel();
  gSyncSmartLocBtn();
  if (typeof updScale === 'function') updScale();
}

export function toggleNavReturnZone() {
  if (!isPedestrianRouteNav()) return;
  if (getNavSolarContext().isDarkNow) { syncNavRzUi(); return; }
  ensureNavRzSub();
  const api = rzApi();
  if (!api) return;
  const on = typeof api.isOverlayActive === 'function' ? api.isOverlayActive() : Boolean(api.getOverlaySummary && api.getOverlaySummary().active);
  if (on) {
    api.stopOverlayOnly('nav');
    if (typeof api.isOverlayActive === 'function' && api.isOverlayActive()) api.stopOverlayOnly();
  } else if (typeof api.setOverlayOnly === 'function') {
    api.setOverlayOnly(true, { source: 'nav', routeSnap: { kind: 'nav', pts: navState.navT.rt.pts, prof: navState.navT.prof }, baseName: t('nav.routeStartBase') });
  }
  syncNavRzUi(api.getOverlaySummary ? api.getOverlaySummary() : null);
  if (typeof globalThis.gBeep === 'function') globalThis.gBeep(true);
}

export function onNavFollowStart(rt, pf) {
  ensureNavRzSub();
  const api = rzApi();
  const solar = getNavSolarContext(rt && rt.pts ? rt.pts[0] : null);
  if (pf === 'car' || solar.isDarkNow) {
    if (api && typeof api.stopOverlayOnly === 'function') api.stopOverlayOnly();
    syncNavRzUi();
    if (pf === 'car') { requestAnimationFrame(() => syncNavHeightVar()); return; }
  } else if (api && typeof api.isOverlayActive === 'function' && api.isOverlayActive()) {
    const sum = api.getOverlaySummary ? api.getOverlaySummary() : null;
    const snap = { kind: 'nav', pts: rt.pts, prof: pf };
    if (sum && sum.source && sum.source !== 'nav' && typeof api.transferOverlaySource === 'function') api.transferOverlaySource(sum.source, 'nav', snap);
    else if (typeof api.syncOverlayRoute === 'function') api.syncOverlayRoute('nav', snap);
  }
  const st = syncNavRzBtnVisibility(rt && rt.pts ? rt.pts[0] : null);
  syncNavRzUi(st.sum);
  const btn = $('navRzBtn');
  if (btn && st.showBtn && typeof document !== 'undefined' && document.body && document.body.classList.contains('g-glove')) btn.classList.add('gFocus');
  const initBrg = computePedestrianTargetBearing(rt, coreState.me, null);
  applyCourseUpCamera(rt, initBrg != null ? initBrg : 0, true);
  requestAnimationFrame(() => syncNavHeightVar());
}

export function updatePedestrianCourseUp(rt, snap) {
  if (!isPedestrianRouteNav() || !coreState.locLock || !coreState.mapRot || !rt) return;
  const spd = coreState.lastGpsSpeedMps;
  if (spd == null || !Number.isFinite(spd) || spd < 0.8) return;
  const targetBrg = computePedestrianTargetBearing(rt, snap ? snap.pt : coreState.me, snap);
  if (targetBrg == null || !Number.isFinite(targetBrg)) return;
  navState.gpsMode = true;
  navState.lastGpsCourseAt = Date.now();
  coreState.meCourseAt = navState.lastGpsCourseAt;
  setHdg(targetBrg, false);
}

export function resumePedestrianNavCourseUp() {
  if (!isPedestrianRouteNav()) return false;
  const rt = navState.navT.rt;
  const targetBrg = computePedestrianTargetBearing(rt, coreState.me, navState.navT.lastSnap);
  applyCourseUpCamera(rt, targetBrg != null ? targetBrg : (Number.isFinite(navState.hdg) ? navState.hdg : 0), true);
  return true;
}

export function onNavStopCleanup(wasPedNav, preserveRz = false) {
  const api = rzApi();
  if (!preserveRz && api && typeof api.stopOverlayOnly === 'function') api.stopOverlayOnly('nav');
  const btn = $('navRzBtn');
  if (btn) { btn.classList.add('hide'); btn.classList.remove('is-on', 'gFocus'); btn.setAttribute('aria-pressed', 'false'); }
  if (typeof document !== 'undefined' && document.documentElement) document.documentElement.style.setProperty('--vp-nav-h', '0px');
  if (wasPedNav && !preserveRz) {
    coreState.mapRot = false; coreState.mapRotDeg = 0; coreState.mapAng = 0; navState.lastCrDeg = 0;
    setRotOrig(0.5);
    if (coreState.map && typeof coreState.map.clearPendingBearing === 'function') coreState.map.clearPendingBearing();
    if (coreState.map && coreState.map._ml && typeof coreState.map._ml.easeTo === 'function') {
      coreState.map._ml.easeTo({ bearing: 0, padding: { top: 0, right: 0, bottom: 0, left: 0 }, duration: 280 });
    } else if (coreState.map && typeof coreState.map.alignNorth === 'function') {
      coreState.map.alignNorth(280);
    }
    applyHdg(true);
    updRotLabel();
    gSyncSmartLocBtn();
    if (typeof updScale === 'function') updScale();
  }
}

export function initNavRzCamera() {
  if (navRzBound) return;
  navRzBound = true;
  ensureNavRzSub();
  const btn = $('navRzBtn');
  if (btn) btn.addEventListener('click', (e) => { e.stopPropagation(); toggleNavReturnZone(); });
  const navEl = $('nav');
  if (navEl && typeof ResizeObserver === 'function') {
    navResizeObs = new ResizeObserver(() => syncNavHeightVar());
    navResizeObs.observe(navEl);
  }
  if (typeof globalThis.addEventListener === 'function') globalThis.addEventListener('resize', () => syncNavHeightVar());
  syncNavHeightVar();
}
