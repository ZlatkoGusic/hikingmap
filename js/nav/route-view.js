// ViaPeak — Route lifecycle, card handlers, save/GPX export & info observer (Level 2)
import { coreState } from '../core/state.js';
import { t, getAppLocaleTag } from '../core/i18n.js';
import { navState } from './state.js';
import { enrichRouteSegmentOfflineDem, applyActiveAltToSeg, getRouteSurfaceMeta } from './route-cache.js';
import { setRouteCardHandlers, buildRouteToProfileAnalysis, buildRouteToRzSnap, updateRouteCardRzUi, renderRouteToCard, clearRouteToCardDom } from './route-card.js';
import { setRouteDrawHandlers, getRouteThemeMode, isReturnZoneFocusActive, routeSetScrubMarker, routeFitMap, routeDraw } from './route-map-draw.js';
import { sunTimes, hm } from './scale-sun-sos.js';

export { routeSetScrubMarker, routeFitMap, routeDraw };

let infoObserverBound = false, rzSubBound = false, promotingToRz = false, lastRzFocus = false;
const rzApi = () => coreState.returnZoneApi;

function getRouteDarkInfo(pt) {
  const ref = pt || (navState.rPts && navState.rPts[0]) || coreState.me || null;
  if (!ref || typeof HikeMath === 'undefined' || typeof HikeMath.isSolarDarkNow !== 'function') return { isDarkNow: false, dawnHm: '' };
  const now = new Date(), nowMs = now.getTime();
  const sToday = sunTimes(now, ref.lat, ref.lng);
  const sTom = sunTimes(new Date(nowMs + 86400000), ref.lat, ref.lng);
  const dawnMs = sToday && sToday.dawn ? sToday.dawn.getTime() : NaN;
  const duskMs = sToday && sToday.dusk ? sToday.dusk.getTime() : NaN;
  const isDarkNow = HikeMath.isSolarDarkNow(nowMs, dawnMs, duskMs);
  if (!isDarkNow) return { isDarkNow: false, dawnHm: '' };
  const nextDawnMs = typeof HikeMath.resolveNextCivilDawnMs === 'function'
    ? HikeMath.resolveNextCivilDawnMs(nowMs, dawnMs, duskMs, sTom && sTom.dawn ? sTom.dawn.getTime() : NaN)
    : NaN;
  return { isDarkNow: true, dawnHm: Number.isFinite(nextDawnMs) ? hm(new Date(nextDawnMs)) : '' };
}

function syncRouteFocusRedraw() {
  const nextFocus = isReturnZoneFocusActive();
  if (nextFocus === lastRzFocus) return;
  lastRzFocus = nextFocus;
  if (typeof mode !== 'undefined' && mode === 'route' && navState.rSegs.length) routeDraw();
}

function ensureRzSub() {
  const api = rzApi();
  if (rzSubBound || !api || typeof api.subscribeOverlay !== 'function') return;
  rzSubBound = true;
  lastRzFocus = isReturnZoneFocusActive();
  api.subscribeOverlay((sum) => {
    updateRouteCardRzUi(sum);
    syncRouteFocusRedraw();
  });
}

const isRouteCardOpen = () => Boolean($('ip') && ($('ip').classList.contains('open') || $('ip').classList.contains('vp-host')) && info.querySelector('[data-vp-tool="route-to"]'));

export function routeCloseCard(opts = null) {
  const preserveDeep = Boolean(opts && opts.preserveDeep);
  if (!preserveDeep && !(opts && opts.keepRzOverlay) && rzApi()) rzApi().stopOverlayOnly('route');
  routeSetScrubMarker(null);
  if (!preserveDeep) navState.routeDeepOpen = false;
  navState.routeStatusMsg = ''; navState.routeStatusOk = false;
  token++; clearRouteToCardDom();
}

export function handleRouteToBack(fromMapTap = false) {
  const ip = $('ip'), card = info.querySelector('[data-vp-tool="route-to"]');
  if (!ip || !ip.classList.contains('vp-host') || !card) return false;
  const st = card.getAttribute('data-vp-state');
  if (st !== 'loading' && st !== 'gps-wait' && navState.routeDeepOpen) { navState.routeDeepOpen = false; routeInfo('deep'); return true; }
  if (fromMapTap) return false;
  if (typeof gAbortRouteRequest === 'function') gAbortRouteRequest();
  routeCloseCard(); return true;
}

export function initInfoObserver() {
  if (infoObserverBound) return;
  infoObserverBound = true;
  ensureRzSub();
  setRouteDrawHandlers({
    onPickAlt: (idx, fromMap) => routePickAlt(idx, fromMap),
    onOpenCard: () => { if (!isRouteCardOpen()) { if (typeof gBeep === 'function') gBeep(true); routeInfo(); } },
    onPtDelAsk: (idx) => routePtDelAsk(idx)
  });
  setRouteCardHandlers({
    onPickAlt: (idx, fromMap, focusKey) => routePickAlt(idx, fromMap, focusKey),
    onFollow: () => {
      const api = rzApi();
      const pf = (navState.rSegs[navState.rSegs.length - 1] && navState.rSegs[navState.rSegs.length - 1].prof) || navState.rtProfVal;
      if (api) {
        if (pf !== 'car' && typeof api.isOverlayActive === 'function' && api.isOverlayActive() && typeof api.transferOverlaySource === 'function') {
          api.transferOverlaySource('route', 'nav', buildRouteToRzSnap(navState.rSegs, navState.rPts, pf));
        } else {
          api.stopOverlayOnly('route');
        }
      }
      if (typeof navFollowRoute === 'function') navFollowRoute();
    },
    onSave: (focusKey) => routeSave(focusKey),
    onGpx: (focusKey) => routeExportGpx(focusKey),
    onUndo: () => { if (navState.rPts.length > 0) routePtDelAsk(navState.rPts.length - 1); },
    onToggleDeep: (focusKey) => { navState.routeDeepOpen = !navState.routeDeepOpen; routeInfo(focusKey || 'deep'); setTimeout(routeFitMap, 60); },
    onScrub: (ratio) => routeSetScrubMarker(ratio),
    onRzToggle: () => {
      ensureRzSub();
      const api = rzApi(), pf = (navState.rSegs[navState.rSegs.length - 1] && navState.rSegs[navState.rSegs.length - 1].prof) || navState.rtProfVal;
      if (!api || pf === 'car') return;
      if (getRouteDarkInfo(navState.rPts[0]).isDarkNow) { api.stopOverlayOnly('route'); return; }
      const cur = api.getOverlaySummary();
      if (cur && cur.active && cur.source === 'route') api.stopOverlayOnly('route');
      else { const snap = buildRouteToRzSnap(navState.rSegs, navState.rPts, pf); if (snap) api.setOverlayOnly(true, { source: 'route', routeSnap: snap, baseName: t('nav.routeStartBase') }); }
      updateRouteCardRzUi(api.getOverlaySummary());
      lastRzFocus = isReturnZoneFocusActive();
      routeDraw();
    },
    onRzOpen: () => {
      const api = rzApi(); if (!api) return;
      promotingToRz = true;
      try { routeCloseCard({ keepRzOverlay: true }); api.promoteOverlayToCard(); } finally { promotingToRz = false; }
    }
  });
  new MutationObserver(() => {
    const has = !!info.textContent.trim(), ip = $('ip');
    if (!has || !info.querySelector('[data-vp-tool="route-to"]')) {
      routeSetScrubMarker(null);
      if (!navState.routeViaMode && !promotingToRz && rzApi()) rzApi().stopOverlayOnly('route');
    }
    ip.classList.toggle('open', has);
    ip.classList.toggle('route-dock', has && !!info.querySelector('.rtDock'));
    ip.classList.toggle('rad-panel', has && !!info.querySelector('.radPanel'));
    if (!has) {
      if (!navState.routeViaMode) navState.routeDeepOpen = false;
      ip.classList.remove('vp-host', 'vp-expanded');
      if (ip.hasAttribute('style')) ip.removeAttribute('style');
      lastProfData = null; if (prof && prof.hasAttribute('style')) prof.removeAttribute('style');
    } else if (lastProfData && prof && prof.offsetParent !== null) {
      const r = prof.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 3);
      if (r.width > 0 && (Math.abs(prof.width - Math.round(r.width * dpr)) > 2 || Math.abs(prof.height - Math.round(r.height * dpr)) > 2)) drawProfile(lastProfData.el, lastProfData.totalDistM);
    }
    if (typeof gUpdateCross === 'function') gUpdateCross();
  }).observe(info, { childList: true, subtree: true, characterData: true });
  let lastTheme = getRouteThemeMode();
  if (typeof document !== 'undefined' && document.body) {
    new MutationObserver(() => {
      const next = getRouteThemeMode();
      if (next === lastTheme) return;
      lastTheme = next;
      if (typeof mode !== 'undefined' && mode === 'route' && navState.rSegs.length) routeDraw();
    }).observe(document.body, { attributes: true, attributeFilter: ['data-theme', 'class'] });
  }
}

export function routePickAlt(idx, fromMap = false, focusKey = null) {
  const seg = navState.rSegs[navState.rSegs.length - 1];
  if (!seg || !seg.alts || !seg.alts[idx]) return;
  seg.userPickedAlt = true;
  applyActiveAltToSeg(seg, idx);
  navState.routeStatusMsg = ''; navState.routeStatusOk = false;
  if (typeof gSnapAltIdx !== 'undefined') gSnapAltIdx = null;
  if (typeof gSnapRouteOpen !== 'undefined') gSnapRouteOpen = false;
  if (typeof gSnapCool !== 'undefined') gSnapCool = Date.now() + 550;
  if (fromMap) { navState.gRouteTapBlockUntil = Date.now() + 350; if (typeof gBeep === 'function') gBeep(true); }
  routeDraw(); routeInfo(focusKey || ('alt-' + idx));
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}

export function routePtDelAsk(idx) {
  if (!navState.rPts[idx]) return;
  const lbl = String.fromCharCode(65 + (idx % 26));
  sheet('<b>' + esc(t('nav.ptDelTitleLbl', { lbl })) + '</b><div class="kv">' + esc(t('nav.ptDelMsgLbl', { lbl, coords: fmtLL(navState.rPts[idx]) })) + '</div>' +
    '<div class="row"><button class="red" onclick="routePtDelYes(' + idx + ')">' + esc(t('nav.ptDelConfirm')) + '</button><button class="gray" onclick="sheet();gUpdateCross();gTickHud()">' + esc(t('nav.ptDelCancel')) + '</button></div>');
}

const hasFiniteAlt = (pts) => pts.length >= 2 && pts.every(p => p && p.alt != null && p.alt !== '' && Number.isFinite(Number(p.alt)));

export async function routeInfo(preserveFocusKey = null) {
  if (navState.rPts.length < 2 || !navState.rSegs.length) return;
  navState.routeViaMode = false;
  if (typeof gSnapRtIdx !== 'undefined' && gSnapRtIdx !== null) { gSnapRtIdx = null; routeDraw(); }
  if (typeof gSnapAltIdx !== 'undefined' && gSnapAltIdx !== null) { gSnapAltIdx = null; routeDraw(); }
  if (typeof gSnapRouteOpen !== 'undefined' && gSnapRouteOpen) { gSnapRouteOpen = false; routeDraw(); }
  const all = navState.rSegs.flatMap(s => s.pts), d = navState.rSegs.reduce((a, s) => a + s.d, 0);
  const a = navState.rPts[0], b = navState.rPts[navState.rPts.length - 1];
  const lastSeg = navState.rSegs[navState.rSegs.length - 1], selIdx = lastSeg ? (lastSeg.altIdx || 0) : 0;
  const pf = (lastSeg && lastSeg.prof) || navState.rtProfVal;
  const alts = navState.rSegs.length === 1 && lastSeg && lastSeg.alts && lastSeg.alts.length > 1 ? lastSeg.alts : null;
  const totalDurSec = navState.rSegs.every(s => s.durSec != null) ? navState.rSegs.reduce((acc, s) => acc + s.durSec, 0) : null;
  const hasDirect = navState.rSegs.some(s => s.direct), lastPtLbl = String.fromCharCode(65 + ((navState.rPts.length - 1) % 26));
  const title = navState.routeDestName ? (navState.rPts.length > 2 ? 'A→' + lastPtLbl + ' · ' + navState.routeDestName : navState.routeDestName) : t('nav.routeAB', { lbl: lastPtLbl });
  ensureRzSub();
  const api = rzApi();
  const darkInfo = getRouteDarkInfo(a);
  if (pf === 'car' || darkInfo.isDarkNow) { if (api) api.stopOverlayOnly('route'); }
  else if (api) { const rs = buildRouteToRzSnap(navState.rSegs, navState.rPts, pf); if (rs) api.syncOverlayRoute('route', rs); }
  let unpavedM = 0, unpavedHint = false;
  if (pf === 'car') {
    for (let i = 0; i < navState.rSegs.length; i++) {
      const seg = navState.rSegs[i];
      const act = seg && Array.isArray(seg.alts) && seg.alts[seg.altIdx || 0] ? seg.alts[seg.altIdx || 0] : seg;
      const sm = getRouteSurfaceMeta(act);
      unpavedM += sm.unpavedM;
      if (sm.unpavedHint) unpavedHint = true;
    }
  }
  const baseModel = { title, pf, distM: d, directDistM: dist(a, b), brgText: brg(bearing(a, b)), alts, selIdx, directFallback: hasDirect, lastPtLbl, deep: navState.routeDeepOpen, preserveFocusKey, darkInfo, rzSummary: api ? api.getOverlaySummary() : null, unpavedM, unpavedHint };
  const my = ++token;
  if (pf === 'car') {
    navState.routeEstMs = HikeMath.calcRouteEtaMs({ distanceM: d, profile: pf, routerDurationSec: totalDurSec });
    renderRouteToCard({ ...baseModel, durMs: navState.routeEstMs, upM: null, dnM: null, analysis: null, demLoading: false });
    return;
  }
  let ptsNow = all, el = hasFiniteAlt(ptsNow) ? ptsNow.map(p => Number(p.alt)) : null;
  if (!el) {
    navState.routeEstMs = HikeMath.calcRouteEtaMs({ distanceM: d, profile: pf });
    renderRouteToCard({ ...baseModel, durMs: navState.routeEstMs, upM: null, dnM: null, analysis: null, demLoading: !hasDirect });
    await Promise.all(navState.rSegs.map(s => enrichRouteSegmentOfflineDem(s)));
    if (my !== token || navState.rPts.length < 2 || !navState.rSegs.length) return;
    ptsNow = navState.rSegs.flatMap(s => s.pts);
    el = hasFiniteAlt(ptsNow) ? ptsNow.map(p => Number(p.alt)) : null;
    if (!el && !hasDirect && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
      const n = Math.min(100, ptsNow.length), S = [], idxs = [];
      for (let i = 0; i < n; i++) { const k = Math.round(i * (ptsNow.length - 1) / Math.max(1, n - 1)); idxs.push(k); S.push(ptsNow[k]); }
      const fetched = await safeElev(S);
      if (my !== token || navState.rPts.length < 2 || !navState.rSegs.length) return;
      if (Array.isArray(fetched) && fetched.length === idxs.length && fetched.every(v => Number.isFinite(Number(v)))) {
        idxs.forEach((k, i) => { ptsNow[k].alt = Number(fetched[i]); });
        for (let i = 0; i < idxs.length - 1; i++) {
          const k0 = idxs[i], k1 = idxs[i + 1];
          for (let k = k0 + 1; k < k1; k++) ptsNow[k].alt = Number(fetched[i]) + ((k - k0) / (k1 - k0)) * (Number(fetched[i + 1]) - Number(fetched[i]));
        }
        el = ptsNow.map(p => Number(p.alt));
      }
    }
  }
  if (api) { const rs = buildRouteToRzSnap(navState.rSegs, navState.rPts, pf); if (rs) api.syncOverlayRoute('route', rs); }
  const nextRz = api ? api.getOverlaySummary() : null;
  if (!el) {
    navState.routeEstMs = HikeMath.calcRouteEtaMs({ distanceM: d, profile: pf });
    renderRouteToCard({ ...baseModel, rzSummary: nextRz, durMs: navState.routeEstMs, upM: null, dnM: null, analysis: null, demLoading: false });
    return;
  }
  const [up, dn] = asc(el);
  navState.routeEstMs = HikeMath.calcRouteEtaMs({ distanceM: d, ascentM: up, profile: pf });
  renderRouteToCard({ ...baseModel, rzSummary: nextRz, durMs: navState.routeEstMs, upM: up, dnM: dn, analysis: buildRouteToProfileAnalysis(ptsNow, d), demLoading: false });
}

export async function routeSave(focusKey = 'save') {
  const pf = (navState.rSegs[0] && navState.rSegs[0].prof) || navState.rtProfVal;
  const modeLbl = pf === 'car' ? t('nav.modeCar') : (pf === 'foot' ? t('nav.modeFoot') : t('nav.modeTrail'));
  const now = new Date();
  const nm = navState.routeDestName ? modeLbl + ' → ' + navState.routeDestName : modeLbl + ' ' + now.toLocaleDateString(getAppLocaleTag()) + ' ' + hm(now);
  const trkObj = { id: 'trk' + Date.now(), name: nm, pts: navState.rSegs.flatMap(s => s.pts), turns: HikeMath.mergeSegmentTurns(navState.rSegs), date: Date.now(), prof: pf, estMs: navState.routeEstMs || null };
  await dbSet('tracks', trkObj.id, trkObj); trackCache[trkObj.id] = trkObj;
  navState.routeStatusMsg = t('nav.savedToRoutes'); navState.routeStatusOk = true;
  routeInfo(focusKey);
}

export function routeExportGpx(focusKey = 'gpx') {
  if (!navState.rSegs.length) return;
  const pf = (navState.rSegs[0] && navState.rSegs[0].prof) || navState.rtProfVal, pi = HikeMath.getRouteProfile(pf);
  const modeLbl = pf === 'car' ? t('nav.modeCar') : (pf === 'foot' ? t('nav.modeFoot') : t('nav.modeTrail'));
  const nm = navState.routeDestName ? modeLbl + ' - ' + navState.routeDestName : t('nav.plannedRoute', { mode: modeLbl });
  const xml = HikeMath.buildRouteGpxXml(nm, navState.rSegs.flatMap(s => s.pts), pi.label);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([xml], { type: 'application/gpx+xml' }));
  a.download = (nm.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'planned-route') + '.gpx';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  navState.routeStatusMsg = t('nav.exportedGpx'); navState.routeStatusOk = true;
  routeInfo(focusKey);
}
