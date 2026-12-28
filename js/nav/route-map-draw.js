// ViaPeak — Route Map Drawing, Focus Mode (Return Zone), Scrub Marker & Dynamic Fit (Level 1)
import { coreState } from '../core/state.js';
import { t } from '../core/i18n.js';
import { navState } from './state.js';

let routeScrubLayer = null;
const drawHandlers = { onPickAlt: null, onOpenCard: null, onPtDelAsk: null };

export function setRouteDrawHandlers(partial) {
  if (partial && typeof partial === 'object') Object.assign(drawHandlers, partial);
}

export function getRouteThemeMode() {
  const b = typeof document !== 'undefined' ? document.body : null;
  if (b && (b.getAttribute('data-theme') === 'night' || b.classList.contains('g-night'))) return 'night';
  return b && b.classList.contains('sat-on') ? 'sat' : 'day';
}

export function getRouteMapPalette() {
  const t = getRouteThemeMode();
  if (t === 'night') return { accent: '#38BDF8', halo: '#0B1220', haloOpacity: 0.92, altCore: '#94A3B8', altHalo: '#0B1220', altHaloOpacity: 0.30, directCore: '#F59E0B', snapCore: '#7DD3FC', snapHalo: '#0369A1', start: '#4ADE80', via: '#1E293B', end: '#38BDF8', pinStroke: '#0B1220', scrubFill: '#38BDF8', scrubStroke: '#0B1220' };
  if (t === 'sat') return { accent: '#38BDF8', halo: '#0B1220', haloOpacity: 0.92, altCore: '#CBD5E1', altHalo: '#0B1220', altHaloOpacity: 0.28, directCore: '#F59E0B', snapCore: '#7DD3FC', snapHalo: '#0369A1', start: '#22C55E', via: '#0F172A', end: '#38BDF8', pinStroke: '#0B1220', scrubFill: '#38BDF8', scrubStroke: '#0B1220' };
  return { accent: '#2563EB', halo: '#FFFFFF', haloOpacity: 0.94, altCore: '#475569', altHalo: '#FFFFFF', altHaloOpacity: 0.30, directCore: '#D96B1F', snapCore: '#38BDF8', snapHalo: '#0369A1', start: '#16A34A', via: '#1E293B', end: '#2563EB', pinStroke: '#FFFFFF', scrubFill: '#2563EB', scrubStroke: '#FFFFFF' };
}

export function isReturnZoneFocusActive() {
  const api = coreState.returnZoneApi;
  if (!api) return false;
  if (typeof api.isOverlayActive === 'function') return Boolean(api.isOverlayActive());
  const sum = typeof api.getOverlaySummary === 'function' ? api.getOverlaySummary() : null;
  return Boolean(sum && sum.active);
}

export function routeSetScrubMarker(ratio) {
  if (routeScrubLayer) { try { map.removeLayer(routeScrubLayer); } catch (e) {} routeScrubLayer = null; }
  if (ratio == null || !Number.isFinite(Number(ratio))) return;
  const pts = navState.rSegs.flatMap(s => s.pts);
  if (pts.length < 2) return;
  const r = Math.max(0, Math.min(1, Number(ratio))), cum = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const step = dist(pts[i - 1], pts[i]);
    if (Number.isFinite(step) && step > 0) total += step;
    cum.push(total);
  }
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

export function routeFitMap() {
  const ll = [];
  const rzFocus = isReturnZoneFocusActive();
  navState.rPts.forEach(p => ll.push([p.lat, p.lng]));
  navState.rSegs.forEach(s => {
    const list = !rzFocus && s.alts && s.alts.length ? s.alts : [s];
    list.forEach(al => {
      const step = Math.max(1, Math.floor(al.pts.length / 40));
      for (let i = 0; i < al.pts.length; i += step) ll.push([al.pts[i].lat, al.pts[i].lng]);
      if (al.pts.length) { const last = al.pts[al.pts.length - 1]; ll.push([last.lat, last.lng]); }
    });
  });
  if (ll.length < 2) return;
  const cardEl = info.querySelector('.vp-rt-card') || $('ip'), cardH = cardEl ? cardEl.getBoundingClientRect().height : 0;
  const dockH = Math.min(Math.round(map.getSize().y * 0.54), cardH > 40 ? Math.round(cardH) : 210);
  const topPad = gTouchMode ? [44, 96] : [30, 56];
  map.fitBounds(L.latLngBounds(ll), { paddingTopLeft: topPad, paddingBottomRight: [24, dockH + (gTouchMode ? 62 : 14)], animate: true });
}

function spaceRouteBadgePointsPx(alts, rawPts) {
  if (!Array.isArray(alts) || alts.length < 2 || typeof map === 'undefined' || !map || typeof map.latLngToContainerPoint !== 'function') return rawPts;
  const proj = (pt) => { try { return pt ? map.latLngToContainerPoint(L.latLng(pt.lat, pt.lng)) : null; } catch (e) { return null; } };
  const pxDist = (a, b) => (a && b ? Math.hypot(a.x - b.x, a.y - b.y) : Infinity);
  const ends = [proj(alts[0] && alts[0].pts && alts[0].pts[0]), proj(alts[0] && alts[0].pts && alts[0].pts[alts[0].pts.length - 1])].filter(Boolean);
  const placed = [], out = [];
  for (let i = 0; i < alts.length; i++) {
    const pts = alts[i] && Array.isArray(alts[i].pts) ? alts[i].pts : [];
    const base = rawPts[i] || pts[pts.length >> 1];
    if (!base || pts.length < 2) { out.push(base); continue; }
    const basePx = proj(base);
    const minClear = (px) => {
      let best = Infinity;
      for (let k = 0; k < placed.length; k++) best = Math.min(best, pxDist(px, placed[k]));
      for (let k = 0; k < ends.length; k++) best = Math.min(best, pxDist(px, ends[k]) - 4);
      return best;
    };
    let chosen = base, chosenPx = basePx, bestClr = minClear(basePx);
    if (bestClr < 32) {
      for (let step = 0; step <= 20; step++) {
        const idx = Math.max(1, Math.min(pts.length - 2, Math.round((0.10 + (step / 20) * 0.80) * (pts.length - 1))));
        const cand = pts[idx], cPx = proj(cand), clr = minClear(cPx);
        if (clr > bestClr + 0.5) { bestClr = clr; chosen = cand; chosenPx = cPx; }
      }
    }
    if (chosenPx) placed.push(chosenPx);
    out.push(chosen);
  }
  return out;
}

export function routeDraw() {
  routeSetScrubMarker(null);
  tools.clearLayers();
  const multiSeg = navState.rSegs.length > 1, pal = getRouteMapPalette(), ptLen = navState.rPts.length;
  const rzFocus = isReturnZoneFocusActive();
  navState.rSegs.forEach((s) => {
    const showAlts = !multiSeg && !rzFocus && s.alts && s.alts.length > 1;
    if (showAlts) {
      s.alts.forEach((al, idx) => {
        if (idx === (s.altIdx || 0)) return;
        const pts = al.pts.map(p => [p.lat, p.lng]), isSnap = typeof gSnapAltIdx !== 'undefined' && gSnapAltIdx === idx;
        L.polyline(pts, { color: isSnap ? pal.snapHalo : pal.altHalo, weight: isSnap ? 7.5 : 5, opacity: isSnap ? 0.9 : pal.altHaloOpacity, interactive: false }).addTo(tools);
        L.polyline(pts, { color: isSnap ? pal.snapCore : pal.altCore, weight: isSnap ? 4.2 : 2.6, dashArray: isSnap ? null : '6 6', opacity: isSnap ? 0.96 : 0.46, interactive: false }).addTo(tools);
        L.polyline(pts, { color: '#000', weight: 26, opacity: 0, interactive: true }).addTo(tools).on('click', e => {
          if (typeof gTouchMode !== 'undefined' && !gTouchMode) return;
          L.DomEvent.stopPropagation(e);
          if (drawHandlers.onPickAlt) drawHandlers.onPickAlt(idx, true);
        });
      });
    }
    const selPts = s.pts.map(p => [p.lat, p.lng]);
    if (typeof gSnapRouteOpen !== 'undefined' && gSnapRouteOpen) L.polyline(selPts, { color: pal.snapCore, weight: 10.5, opacity: 0.55, interactive: false }).addTo(tools);
    L.polyline(selPts, { color: pal.halo, weight: s.direct ? 7.5 : 8, opacity: pal.haloOpacity, interactive: false }).addTo(tools);
    L.polyline(selPts, { color: s.direct ? pal.directCore : pal.accent, weight: s.direct ? 4 : 4.5, dashArray: s.direct ? '8 7' : null, opacity: 0.99, interactive: false }).addTo(tools);
    const onActiveTap = (e) => {
      if ((typeof gTouchMode !== 'undefined' && !gTouchMode) || navState.routeViaMode) return;
      L.DomEvent.stopPropagation(e);
      navState.gRouteTapBlockUntil = Date.now() + 350;
      if (drawHandlers.onOpenCard) drawHandlers.onOpenCard();
    };
    L.polyline(selPts, { color: '#000', weight: 22, opacity: 0, interactive: true }).addTo(tools).on('click', onActiveTap);
    if (showAlts) {
      const hm = globalThis.HikeMath;
      const rawBadgePts = hm && typeof hm.pickRouteAltBadgePoints === 'function' ? hm.pickRouteAltBadgePoints(s.alts) : s.alts.map((a) => a.pts[a.pts.length >> 1]);
      const badgePts = spaceRouteBadgePointsPx(s.alts, rawBadgePts);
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
          L.DomEvent.stopPropagation(e);
          if (drawHandlers.onPickAlt) drawHandlers.onPickAlt(idx, true);
        });
      });
    } else if (s.direct) {
      const m = L.latLng((s.pts[0].lat + s.pts[s.pts.length - 1].lat) / 2, (s.pts[0].lng + s.pts[s.pts.length - 1].lng) / 2);
      if (m) label([m.lat, m.lng], t('nav.directMapLbl', { dist: fmtD(s.d) }));
    }
  });
  navState.rPts.forEach((p, i) => {
    const isPtSnap = typeof gSnapRtIdx !== 'undefined' && gSnapRtIdx === i, lbl = String.fromCharCode(65 + (i % 26));
    const pinFill = i === 0 ? pal.start : (i === ptLen - 1 ? pal.end : pal.via);
    const onPtTap = e => {
      if (typeof gTouchMode !== 'undefined' && !gTouchMode) return;
      L.DomEvent.stopPropagation(e);
      navState.gRouteTapBlockUntil = Date.now() + 350;
      if (typeof gBeep === 'function') gBeep(true);
      if (drawHandlers.onPtDelAsk) drawHandlers.onPtDelAsk(i);
    };
    if (isPtSnap) L.circleMarker(p, { radius: 16, color: pal.snapCore, weight: 3, fillColor: pal.accent, fillOpacity: 0.24, interactive: false }).addTo(tools);
    L.circleMarker(p, { radius: 9, color: pal.pinStroke, weight: 2.2, fillColor: pinFill, fillOpacity: 1, interactive: false }).addTo(tools);
    L.circleMarker(p, { radius: 24, stroke: false, weight: 0, opacity: 0, fillOpacity: 0, interactive: true }).addTo(tools).on('click', onPtTap);
    L.marker(p, { interactive: true, zIndexOffset: isPtSnap ? 720 : 650, icon: L.divIcon({ className: 'lbl', iconSize: [0, 0], html: '<span class="cr pt-badge' + (isPtSnap ? ' pt-snap' : '') + '">' + lbl + '</span>' }) }).addTo(tools).on('click', onPtTap);
  });
}
