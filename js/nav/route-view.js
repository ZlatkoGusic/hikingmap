// ViaPeak — Route map rendering, scrub marker, dynamic fit, save/GPX export & info observer (Level 2)
import { coreState } from '../core/state.js';
import { navState } from './state.js';
import { enrichRouteSegmentOfflineDem } from './route-cache.js';
import { setRouteCardHandlers, buildRouteToProfileAnalysis, buildRouteToRzSnap, updateRouteCardRzUi, renderRouteToCard, clearRouteToCardDom } from './route-card.js';

let infoObserverBound = false, rzSubBound = false, promotingToRz = false, routeScrubLayer = null;
const rzApi = () => coreState.returnZoneApi;
function ensureRzSub() {
  const api = rzApi();
  if (rzSubBound || !api || typeof api.subscribeOverlay !== 'function') return;
  rzSubBound = true;
  api.subscribeOverlay((sum) => updateRouteCardRzUi(sum));
}

const isRouteCardOpen = () => Boolean($('ip') && ($('ip').classList.contains('open') || $('ip').classList.contains('vp-host')) && info.querySelector('[data-vp-tool="route-to"]'));

function getRouteThemeMode() {
  const b = typeof document !== 'undefined' ? document.body : null;
  if (b && (b.getAttribute('data-theme') === 'night' || b.classList.contains('g-night'))) return 'night';
  return b && b.classList.contains('sat-on') ? 'sat' : 'day';
}

function getRouteMapPalette() {
  const t = getRouteThemeMode();
  if (t === 'night') return { accent: '#38BDF8', halo: '#0B1220', haloOpacity: 0.92, altCore: '#94A3B8', altHalo: '#0B1220', altHaloOpacity: 0.82, directCore: '#F59E0B', snapCore: '#7DD3FC', snapHalo: '#0369A1', start: '#4ADE80', via: '#1E293B', end: '#38BDF8', pinStroke: '#0B1220', scrubFill: '#38BDF8', scrubStroke: '#0B1220' };
  if (t === 'sat') return { accent: '#38BDF8', halo: '#0B1220', haloOpacity: 0.92, altCore: '#CBD5E1', altHalo: '#0B1220', altHaloOpacity: 0.78, directCore: '#F59E0B', snapCore: '#7DD3FC', snapHalo: '#0369A1', start: '#22C55E', via: '#0F172A', end: '#38BDF8', pinStroke: '#0B1220', scrubFill: '#38BDF8', scrubStroke: '#0B1220' };
  return { accent: '#2563EB', halo: '#FFFFFF', haloOpacity: 0.94, altCore: '#475569', altHalo: '#FFFFFF', altHaloOpacity: 0.88, directCore: '#D96B1F', snapCore: '#38BDF8', snapHalo: '#0369A1', start: '#16A34A', via: '#1E293B', end: '#2563EB', pinStroke: '#FFFFFF', scrubFill: '#2563EB', scrubStroke: '#FFFFFF' };
}

export function routeSetScrubMarker(ratio) {
  if (routeScrubLayer) { try { map.removeLayer(routeScrubLayer); } catch (e) {} routeScrubLayer = null; }
  if (ratio == null || !Number.isFinite(Number(ratio))) return;
  const pts = navState.rSegs.flatMap(s => s.pts);
  if (pts.length < 2) return;
  const r = Math.max(0, Math.min(1, Number(ratio))), cum = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i++) { const step = dist(pts[i - 1], pts[i]); if (Number.isFinite(step) && step > 0) total += step; cum.push(total); }
  let target = pts[Math.round(r * (pts.length - 1))];
  if (total > 0) {
    const goal = r * total;
    for (let i = 1; i < pts.length; i++) {
      if (cum[i] >= goal || i === pts.length - 1) {
        const span = cum[i] - cum[i - 1], t = span > 0 ? Math.max(0, Math.min(1, (goal - cum[i - 1]) / span)) : 0;
        target = { lat: pts[i - 1].lat + (pts[i].lat - pts[i - 1].lat) * t, lng: pts[i - 1].lng + (pts[i].lng - pts[i - 1].lng) * t };
        break;
      }
    }
  }
  const pal = getRouteMapPalette();
  routeScrubLayer = L.circleMarker([target.lat, target.lng], { radius: 6, color: pal.scrubStroke, weight: 2.2, fillColor: pal.scrubFill, fillOpacity: 1, interactive: false }).addTo(map);
}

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
  setRouteCardHandlers({
    onPickAlt: (idx, fromMap, focusKey) => routePickAlt(idx, fromMap, focusKey),
    onFollow: () => { if (rzApi()) rzApi().stopOverlayOnly('route'); if (typeof navFollowRoute === 'function') navFollowRoute(); },
    onSave: (focusKey) => routeSave(focusKey),
    onGpx: (focusKey) => routeExportGpx(focusKey),
    onUndo: () => { if (navState.rPts.length > 0) routePtDelAsk(navState.rPts.length - 1); },
    onToggleDeep: (focusKey) => { navState.routeDeepOpen = !navState.routeDeepOpen; routeInfo(focusKey || 'deep'); setTimeout(routeFitMap, 60); },
    onScrub: (ratio) => routeSetScrubMarker(ratio),
    onRzToggle: () => {
      ensureRzSub();
      const api = rzApi(), pf = (navState.rSegs[navState.rSegs.length - 1] && navState.rSegs[navState.rSegs.length - 1].prof) || navState.rtProfVal;
      if (!api || pf === 'car') return;
      const cur = api.getOverlaySummary();
      if (cur && cur.active && cur.source === 'route') api.stopOverlayOnly('route');
      else { const snap = buildRouteToRzSnap(navState.rSegs, navState.rPts, pf); if (snap) api.setOverlayOnly(true, { source: 'route', routeSnap: snap, baseName: 'Početak rute' }); }
      updateRouteCardRzUi(api.getOverlaySummary());
    },
    onRzOpen: () => {
      const api = rzApi(); if (!api) return;
      promotingToRz = true;
      try { routeCloseCard({ keepRzOverlay: true }); api.promoteOverlayToCard(); } finally { promotingToRz = false; }
    }
  });
  new MutationObserver(() => {
    const has = !!info.textContent.trim(), ip = $('ip');
    if (!has || !info.querySelector('[data-vp-tool="route-to"]')) { routeSetScrubMarker(null); if (!navState.routeViaMode && !promotingToRz && rzApi()) rzApi().stopOverlayOnly('route'); }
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

export function routeFitMap() {
  const ll = [];
  navState.rPts.forEach(p => ll.push([p.lat, p.lng]));
  navState.rSegs.forEach(s => (s.alts && s.alts.length ? s.alts : [s]).forEach(al => {
    const step = Math.max(1, Math.floor(al.pts.length / 40));
    for (let i = 0; i < al.pts.length; i += step) ll.push([al.pts[i].lat, al.pts[i].lng]);
    if (al.pts.length) { const last = al.pts[al.pts.length - 1]; ll.push([last.lat, last.lng]); }
  }));
  if (ll.length < 2) return;
  const cardEl = info.querySelector('.vp-rt-card') || $('ip'), cardH = cardEl ? cardEl.getBoundingClientRect().height : 0;
  const dockH = Math.min(Math.round(map.getSize().y * 0.54), cardH > 40 ? Math.round(cardH) : 210);
  const topPad = gTouchMode ? [44, 96] : [30, 56];
  map.fitBounds(L.latLngBounds(ll), { paddingTopLeft: topPad, paddingBottomRight: [24, dockH + (gTouchMode ? 62 : 14)], animate: true });
}

export function routePickAlt(idx, fromMap = false, focusKey = null) {
  const seg = navState.rSegs[navState.rSegs.length - 1];
  if (!seg || !seg.alts || !seg.alts[idx]) return;
  const al = seg.alts[idx];
  seg.altIdx = idx; seg.pts = al.pts; seg.d = al.d; seg.up = al.up || 0; seg.dn = al.dn || 0;
  seg.durSec = al.durSec; seg.ms = al.ms; seg.direct = !!al.direct; seg.turns = al.turns || []; seg.via = al.via || '';
  navState.routeStatusMsg = ''; navState.routeStatusOk = false;
  if (typeof gSnapAltIdx !== 'undefined') gSnapAltIdx = null;
  if (typeof gSnapRouteOpen !== 'undefined') gSnapRouteOpen = false;
  if (typeof gSnapCool !== 'undefined') gSnapCool = Date.now() + 550;
  if (fromMap) { navState.gRouteTapBlockUntil = Date.now() + 350; if (typeof gBeep === 'function') gBeep(true); }
  routeDraw(); routeInfo(focusKey || ('alt-' + idx));
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}

export function routeDraw() {
  routeSetScrubMarker(null);
  tools.clearLayers();
  const multiSeg = navState.rSegs.length > 1, pal = getRouteMapPalette(), ptLen = navState.rPts.length;
  navState.rSegs.forEach((s) => {
    const showAlts = !multiSeg && s.alts && s.alts.length > 1;
    if (showAlts) {
      s.alts.forEach((al, idx) => {
        if (idx === (s.altIdx || 0)) return;
        const pts = al.pts.map(p => [p.lat, p.lng]), isSnap = typeof gSnapAltIdx !== 'undefined' && gSnapAltIdx === idx;
        L.polyline(pts, { color: isSnap ? pal.snapHalo : pal.altHalo, weight: isSnap ? 7.5 : 6, opacity: isSnap ? 0.9 : pal.altHaloOpacity, interactive: false }).addTo(tools);
        L.polyline(pts, { color: isSnap ? pal.snapCore : pal.altCore, weight: isSnap ? 4.2 : 3.2, dashArray: isSnap ? null : '6 6', opacity: 0.96, interactive: false }).addTo(tools);
        L.polyline(pts, { color: '#000', weight: 26, opacity: 0, interactive: true }).addTo(tools).on('click', e => { if (typeof gTouchMode !== 'undefined' && !gTouchMode) return; L.DomEvent.stopPropagation(e); routePickAlt(idx, true); });
      });
    }
    const selPts = s.pts.map(p => [p.lat, p.lng]);
    if (typeof gSnapRouteOpen !== 'undefined' && gSnapRouteOpen) L.polyline(selPts, { color: pal.snapCore, weight: 10.5, opacity: 0.55, interactive: false }).addTo(tools);
    L.polyline(selPts, { color: pal.halo, weight: s.direct ? 7.5 : 8, opacity: pal.haloOpacity, interactive: false }).addTo(tools);
    L.polyline(selPts, { color: s.direct ? pal.directCore : pal.accent, weight: s.direct ? 4 : 4.5, dashArray: s.direct ? '8 7' : null, opacity: 0.99, interactive: false }).addTo(tools);
    const onActiveTap = (e) => {
      if ((typeof gTouchMode !== 'undefined' && !gTouchMode) || navState.routeViaMode) return;
      L.DomEvent.stopPropagation(e); navState.gRouteTapBlockUntil = Date.now() + 350;
      if (!isRouteCardOpen()) { if (typeof gBeep === 'function') gBeep(true); routeInfo(); }
    };
    L.polyline(selPts, { color: '#000', weight: 22, opacity: 0, interactive: true }).addTo(tools).on('click', onActiveTap);
    if (showAlts) {
      const hm = globalThis.HikeMath;
      const badgePts = hm && typeof hm.pickRouteAltBadgePoints === 'function' ? hm.pickRouteAltBadgePoints(s.alts) : s.alts.map((a) => a.pts[a.pts.length >> 1]);
      s.alts.forEach((al, idx) => {
        const bp = badgePts[idx] || al.pts[al.pts.length >> 1];
        if (!bp) return;
        const isActive = idx === (s.altIdx || 0), isSnap = !isActive && typeof gSnapAltIdx !== 'undefined' && gSnapAltIdx === idx;
        const cls = 'vp-rt-map-badge' + (isActive ? ' is-active' : ' is-alt') + (isSnap ? ' is-snap' : '');
        L.marker([bp.lat, bp.lng], {
          interactive: true,
          zIndexOffset: isSnap ? 650 : (isActive ? 600 : 0),
          icon: L.divIcon({ className: 'vp-rt-badge-ico', iconSize: [26, 26], iconAnchor: [13, 13], html: '<span class="' + cls + '">' + (idx + 1) + '</span>' })
        }).addTo(tools).on('click', (e) => {
          if (isActive) { onActiveTap(e); return; }
          if (typeof gTouchMode !== 'undefined' && !gTouchMode) return;
          L.DomEvent.stopPropagation(e); routePickAlt(idx, true);
        });
      });
    } else if (s.direct) {
      const m = L.latLng((s.pts[0].lat + s.pts[s.pts.length - 1].lat) / 2, (s.pts[0].lng + s.pts[s.pts.length - 1].lng) / 2);
      if (m) label([m.lat, m.lng], 'Zračno · ' + fmtD(s.d));
    }
  });
  navState.rPts.forEach((p, i) => {
    const isPtSnap = typeof gSnapRtIdx !== 'undefined' && gSnapRtIdx === i, lbl = String.fromCharCode(65 + (i % 26));
    const pinFill = i === 0 ? pal.start : (i === ptLen - 1 ? pal.end : pal.via);
    const onPtTap = e => { if (typeof gTouchMode !== 'undefined' && !gTouchMode) return; L.DomEvent.stopPropagation(e); navState.gRouteTapBlockUntil = Date.now() + 350; if (typeof gBeep === 'function') gBeep(true); routePtDelAsk(i); };
    if (isPtSnap) L.circleMarker(p, { radius: 16, color: pal.snapCore, weight: 3, fillColor: pal.accent, fillOpacity: 0.24, interactive: false }).addTo(tools);
    L.circleMarker(p, { radius: 9, color: pal.pinStroke, weight: 2.2, fillColor: pinFill, fillOpacity: 1, interactive: false }).addTo(tools);
    L.circleMarker(p, { radius: 24, stroke: false, weight: 0, opacity: 0, fillOpacity: 0, interactive: true }).addTo(tools).on('click', onPtTap);
    L.marker(p, { interactive: true, zIndexOffset: isPtSnap ? 720 : 650, icon: L.divIcon({ className: 'lbl', iconSize: [0, 0], html: '<span class="cr pt-badge' + (isPtSnap ? ' pt-snap' : '') + '">' + lbl + '</span>' }) }).addTo(tools).on('click', onPtTap);
  });
}

export function routePtDelAsk(idx) {
  if (!navState.rPts[idx]) return;
  const lbl = String.fromCharCode(65 + (idx % 26));
  sheet('<b>Obrisati tačku ' + lbl + '?</b><div class="kv">Želite li obrisati tačku <b>' + lbl + '</b> (' + fmtLL(navState.rPts[idx]) + ') iz planirane rute?</div>' +
    '<div class="row"><button class="red" onclick="routePtDelYes(' + idx + ')">Da, obriši</button><button class="gray" onclick="sheet();gUpdateCross();gTickHud()">Ne, odustani</button></div>');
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
  const title = navState.routeDestName ? (navState.rPts.length > 2 ? 'A→' + lastPtLbl + ' · ' + navState.routeDestName : navState.routeDestName) : 'Ruta A → ' + lastPtLbl;
  ensureRzSub();
  const api = rzApi();
  if (pf === 'car') { if (api) api.stopOverlayOnly('route'); }
  else if (api) { const rs = buildRouteToRzSnap(navState.rSegs, navState.rPts, pf); if (rs) api.syncOverlayRoute('route', rs); }
  const baseModel = { title, pf, distM: d, directDistM: dist(a, b), brgText: brg(bearing(a, b)), alts, selIdx, directFallback: hasDirect, lastPtLbl, deep: navState.routeDeepOpen, preserveFocusKey, rzSummary: api ? api.getOverlaySummary() : null };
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
  const pf = (navState.rSegs[0] && navState.rSegs[0].prof) || navState.rtProfVal, pi = HikeMath.getRouteProfile(pf);
  const nm = navState.routeDestName ? pi.short + ' → ' + navState.routeDestName : pi.short + ' ' + new Date().toLocaleDateString() + ' ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const t = { id: 'trk' + Date.now(), name: nm, pts: navState.rSegs.flatMap(s => s.pts), turns: HikeMath.mergeSegmentTurns(navState.rSegs), date: Date.now(), prof: pf, estMs: navState.routeEstMs || null };
  await dbSet('tracks', t.id, t); trackCache[t.id] = t;
  navState.routeStatusMsg = 'Spremljeno u Rute'; navState.routeStatusOk = true;
  routeInfo(focusKey);
}

export function routeExportGpx(focusKey = 'gpx') {
  if (!navState.rSegs.length) return;
  const pf = (navState.rSegs[0] && navState.rSegs[0].prof) || navState.rtProfVal, pi = HikeMath.getRouteProfile(pf);
  const nm = navState.routeDestName ? pi.short + ' - ' + navState.routeDestName : 'Planirana ruta (' + pi.short + ')';
  const xml = HikeMath.buildRouteGpxXml(nm, navState.rSegs.flatMap(s => s.pts), pi.label);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([xml], { type: 'application/gpx+xml' }));
  a.download = (nm.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'planirana-ruta') + '.gpx';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  navState.routeStatusMsg = 'GPX izvezen'; navState.routeStatusOk = true;
  routeInfo(focusKey);
}
