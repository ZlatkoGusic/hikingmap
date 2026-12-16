// ViaPeak — Route map rendering, alternatives view, dock info, save/GPX export & info panel observer (Level 2)
import { navState } from './state.js';

let infoObserverBound = false;

export function initInfoObserver() {
  if (infoObserverBound) return;
  infoObserverBound = true;
  new MutationObserver(() => {
    const has = !!info.textContent.trim();
    $('ip').style.display = has ? 'block' : 'none';
    $('ip').classList.toggle('route-dock', has && !!info.querySelector('.rtDock'));
    $('ip').classList.toggle('rad-panel', has && !!info.querySelector('.radPanel'));
    if (!has) { lastProfData = null; prof.removeAttribute('style'); }
    else if (lastProfData && prof.style.display === 'block') {
      const r = prof.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 3);
      if (r.width > 0 && (Math.abs(prof.width - Math.round(r.width * dpr)) > 2 || Math.abs(prof.height - Math.round(r.height * dpr)) > 2)) {
        drawProfile(lastProfData.el, lastProfData.totalDistM);
      }
    }
    if (typeof gUpdateCross === 'function') gUpdateCross();
  }).observe(info, { childList: true, subtree: true, characterData: true });
}

export function routeFitMap() {
  const ll = [];
  navState.rPts.forEach(p => ll.push([p.lat, p.lng]));
  navState.rSegs.forEach(s => {
    (s.alts && s.alts.length ? s.alts : [s]).forEach(al => {
      const step = Math.max(1, Math.floor(al.pts.length / 40));
      for (let i = 0; i < al.pts.length; i += step) ll.push([al.pts[i].lat, al.pts[i].lng]);
      if (al.pts.length) { const last = al.pts[al.pts.length - 1]; ll.push([last.lat, last.lng]); }
    });
  });
  if (ll.length < 2) return;
  const ipRect = $('ip') ? $('ip').getBoundingClientRect().height : 0;
  const dockH = Math.min(Math.round(map.getSize().y * 0.52), ipRect > 40 ? Math.round(ipRect) : 210);
  map.fitBounds(L.latLngBounds(ll), { paddingTopLeft: [24, 24], paddingBottomRight: [24, dockH + (gTouchMode ? 62 : 14)], animate: true });
}

export function routePickAlt(idx, fromMap = false) {
  const seg = navState.rSegs[navState.rSegs.length - 1];
  if (!seg || !seg.alts || !seg.alts[idx]) return;
  const al = seg.alts[idx];
  seg.altIdx = idx; seg.pts = al.pts; seg.d = al.d; seg.durSec = al.durSec; seg.ms = al.ms; seg.direct = !!al.direct; seg.turns = al.turns || []; seg.via = al.via || '';
  if (typeof gSnapAltIdx !== 'undefined') gSnapAltIdx = null;
  if (typeof gSnapRouteOpen !== 'undefined') gSnapRouteOpen = false;
  if (typeof gSnapCool !== 'undefined') gSnapCool = Date.now() + 550;
  if (fromMap) { navState.gRouteTapBlockUntil = Date.now() + 350; if (typeof gBeep === 'function') gBeep(true); }
  navState.gRouteKeepFocus = idx;
  routeDraw(); routeInfo();
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}

export function routeDraw() {
  tools.clearLayers();
  const multiSeg = navState.rSegs.length > 1;
  navState.rSegs.forEach((s, segI) => {
    const showAlts = !multiSeg && s.alts && s.alts.length > 1;
    if (showAlts) {
      s.alts.forEach((al, idx) => {
        if (idx === (s.altIdx || 0)) return;
        const pts = al.pts.map(p => [p.lat, p.lng]);
        const isSnap = typeof gSnapAltIdx !== 'undefined' && gSnapAltIdx === idx;
        L.polyline(pts, { color: isSnap ? '#0369a1' : '#101214', weight: isSnap ? 7.5 : 5.5, opacity: isSnap ? .85 : .55, interactive: false }).addTo(tools);
        L.polyline(pts, { color: isSnap ? '#38bdf8' : '#cbd5e1', weight: isSnap ? 4.2 : 3, dashArray: isSnap ? null : '6 6', opacity: .96, interactive: false }).addTo(tools);
        L.polyline(pts, { color: '#000', weight: 26, opacity: 0.001, interactive: true }).addTo(tools)
          .on('click', e => {
            if (typeof gTouchMode !== 'undefined' && !gTouchMode) return;
            L.DomEvent.stopPropagation(e);
            routePickAlt(idx, true);
          });
        const am = al.pts[al.pts.length >> 1];
        if (am) {
          L.marker([am.lat, am.lng], {
            interactive: true,
            zIndexOffset: isSnap ? 500 : 250,
            icon: L.divIcon({ className: 'lbl', iconSize: [0, 0], html: '<span class="cr alt-badge' + (isSnap ? ' alt-snap' : '') + '">' + (idx + 1) + '</span>' })
          }).addTo(tools).on('click', e => {
            if (typeof gTouchMode !== 'undefined' && !gTouchMode) return;
            L.DomEvent.stopPropagation(e);
            routePickAlt(idx, true);
          });
        }
      });
    }
    const selPts = s.pts.map(p => [p.lat, p.lng]);
    const isSelSnap = typeof gSnapRouteOpen !== 'undefined' && gSnapRouteOpen;
    if (isSelSnap) L.polyline(selPts, { color: '#38bdf8', weight: 10.5, opacity: .55, interactive: false }).addTo(tools);
    L.polyline(selPts, { color: '#141618', weight: 7.5, opacity: .78, interactive: false }).addTo(tools);
    L.polyline(selPts, { color: s.direct ? '#f59e0b' : '#f0622b', weight: 4.5, dashArray: s.direct ? '8 7' : null, opacity: .98, interactive: false }).addTo(tools);
    L.polyline(selPts, { color: '#000', weight: 22, opacity: 0.001, interactive: true }).addTo(tools)
      .on('click', e => {
        if (typeof gTouchMode !== 'undefined' && !gTouchMode) return;
        if (navState.routeViaMode) return;
        L.DomEvent.stopPropagation(e);
        navState.gRouteTapBlockUntil = Date.now() + 350;
        const dockOpen = $('ip').style.display === 'block' && $('ip').classList.contains('route-dock');
        if (!dockOpen) { if (typeof gBeep === 'function') gBeep(true); routeInfo(); }
      });
    const m = s.direct ? L.latLng((s.pts[0].lat + s.pts[s.pts.length - 1].lat) / 2, (s.pts[0].lng + s.pts[s.pts.length - 1].lng) / 2) : s.pts[s.pts.length >> 1];
    if (m) label([m.lat, m.lng], (s.direct ? 'Zračno · ' : showAlts ? '#' + ((s.altIdx || 0) + 1) + ' · ' : '') + fmtD(s.d));
  });
  navState.rPts.forEach((p, i) => {
    const isPtSnap = typeof gSnapRtIdx !== 'undefined' && gSnapRtIdx === i;
    const lbl = String.fromCharCode(65 + (i % 26));
    const onPtTap = e => {
      if (typeof gTouchMode !== 'undefined' && !gTouchMode) return;
      L.DomEvent.stopPropagation(e);
      navState.gRouteTapBlockUntil = Date.now() + 350;
      if (typeof gBeep === 'function') gBeep(true);
      routePtDelAsk(i);
    };
    if (isPtSnap) {
      L.circleMarker(p, { radius: 16, color: '#ff6b57', weight: 3, fillColor: '#ef4444', fillOpacity: .26, interactive: false }).addTo(tools);
    }
    L.circleMarker(p, { radius: 9, color: '#fff', weight: 2.5, fillColor: i === 0 ? '#2e7d32' : '#d93025', fillOpacity: 1, interactive: false }).addTo(tools);
    L.circleMarker(p, { radius: 24, color: '#000', weight: 0, opacity: 0, fillOpacity: 0.001, interactive: true }).addTo(tools).on('click', onPtTap);
    L.marker(p, {
      interactive: true,
      zIndexOffset: isPtSnap ? 720 : 650,
      icon: L.divIcon({ className: 'lbl', iconSize: [0, 0], html: '<span class="cr pt-badge' + (isPtSnap ? ' pt-snap' : '') + '">' + lbl + '</span>' })
    }).addTo(tools).on('click', onPtTap);
  });
}

export function routePtDelAsk(idx) {
  if (!navState.rPts[idx]) return;
  const lbl = String.fromCharCode(65 + (idx % 26));
  sheet('<b>Obrisati tačku ' + lbl + '?</b><div class="kv">Želite li obrisati tačku <b>' + lbl + '</b> (' + fmtLL(navState.rPts[idx]) + ') iz planirane rute?</div>' +
    '<div class="row"><button class="red" onclick="routePtDelYes(' + idx + ')">Da, obriši</button>' +
    '<button class="gray" onclick="sheet();gUpdateCross();gTickHud()">Ne, odustani</button></div>');
}

export async function routeInfo() {
  if (navState.rPts.length < 2 || !navState.rSegs.length) return;
  navState.routeViaMode = false;
  if (typeof gSnapRtIdx !== 'undefined' && gSnapRtIdx !== null) { gSnapRtIdx = null; routeDraw(); }
  if (typeof gSnapAltIdx !== 'undefined' && gSnapAltIdx !== null) { gSnapAltIdx = null; routeDraw(); }
  if (typeof gSnapRouteOpen !== 'undefined' && gSnapRouteOpen) { gSnapRouteOpen = false; routeDraw(); }
  const all = navState.rSegs.flatMap(s => s.pts), d = navState.rSegs.reduce((a, s) => a + s.d, 0), a = navState.rPts[0], b = navState.rPts[navState.rPts.length - 1];
  const lastSeg = navState.rSegs[navState.rSegs.length - 1], selIdx = lastSeg ? (lastSeg.altIdx || 0) : 0;
  const pf = (lastSeg && lastSeg.prof) || navState.rtProfVal, pi = HikeMath.getRouteProfile(pf);
  const alts = navState.rSegs.length === 1 && lastSeg && lastSeg.alts && lastSeg.alts.length > 1 ? lastSeg.alts : null;
  const totalDurSec = navState.rSegs.every(s => s.durSec != null) ? navState.rSegs.reduce((acc, s) => acc + s.durSec, 0) : null;
  const altBtns = alts
    ? '<div class="rtAlts' + (alts.length === 2 ? ' c2' : '') + '">' + alts.map((al, i) => {
        const lbl = pf === 'car' ? (al.via ? esc(al.via) : 'Put ' + (i + 1)) : 'Staza ' + (i + 1);
        return '<button class="rtAlt' + (i === selIdx ? ' rtSel' : '') + '" onclick="routePickAlt(' + i + ')"><span>' + (i === 0 ? '★ ' : '') + lbl + '</span><small>' + fmtD(al.d) + (pf === 'car' ? ' · ' + HikeMath.fmtDurationShort(al.ms) : al.up ? ' · +' + Math.round(al.up) + 'm' : '') + '</small></button>';
      }).join('') + '</div>' : '';
  const actBtns = '<div class="rtActPrimary"><button class="rtGo" onclick="navFollowRoute()">▶ Prati</button><button class="rtVia" onclick="routeStartVia()">＋ Međutačka</button></div>' +
    '<div class="rtAct"><button class="gray" id="bRtSave" onclick="routeSave()">Spremi</button><button class="gray" onclick="routeExportGpx()">GPX</button><button class="gray" onclick="rtProfNext(true)">' + pi.icon + ' ' + pi.short + ' ↻</button></div>';
  const hasDirect = navState.rSegs.some(s => s.direct);
  const nextPtLbl = String.fromCharCode(65 + (navState.rPts.length % 26));
  const foot = '<div class="rtFoot"><span>' + (gTouchMode ? (alts ? 'Dodirni stazu · ili NAZAD → ' + nextPtLbl : 'NAZAD mapa → dodaj ' + nextPtLbl + ', ' + String.fromCharCode(65 + ((navState.rPts.length + 1) % 26)) + '…') : '◀▶ Izbor · OK Potvrdi') + '</span><span id="rtFootMsg">' + (navState.rPts.length > 2 ? navState.rPts.length + ' tačaka · NAZAD → ' + nextPtLbl : 'NAZAD → ' + nextPtLbl) + '</span></div>';
  const lastPtLbl = String.fromCharCode(65 + ((navState.rPts.length - 1) % 26));
  const destTag = navState.routeDestName ? (navState.rPts.length > 2 ? 'A→' + lastPtLbl + ' · ' : '') + '→ ' + esc(navState.routeDestName) + ' · ' : (navState.rPts.length > 2 ? 'A→' + lastPtLbl + ' · ' : '');
  const renderDock = (statsHtml) => '<div class="rtDock">' +
    '<div class="rtHd"><span class="rtDist">' + pi.icon + ' ' + fmtD(d) + '</span><span class="rtMeta">' + destTag + (hasDirect ? 'OFFLINE · ' : alts ? (selIdx + 1) + '/' + alts.length + ' · ' : '') + brg(bearing(a, b)) + '</span><button class="rtUndo" onclick="routePtDelAsk(' + (navState.rPts.length - 1) + ')" title="Obriši tačku ' + lastPtLbl + '">↩ ' + lastPtLbl + '</button></div>' +
    '<div class="rtStats">' + statsHtml + '</div>' +
    altBtns + actBtns + foot + '</div>';
  const my = ++token;
  if (pf === 'car' || hasDirect) {
    const h = HikeMath.calcRouteEtaMs({ distanceM: d, profile: pf, routerDurationSec: pf === 'car' ? totalDurSec : null });
    navState.routeEstMs = h;
    info.innerHTML = renderDock('<span>' + (pf === 'car' ? '🚗' : '⏱') + ' <b>≈ ' + HikeMath.fmtDurationShort(h) + '</b></span><span>' + (hasDirect ? 'Offline zračna linija' : 'Zračno: <b>' + fmtD(dist(a, b)) + '</b>') + '</span>');
    prof.style.display = 'none';
    return;
  }
  let el = all.every(p => p.alt != null) ? all.map(p => p.alt) : null;
  if (!el) {
    const quickH = HikeMath.calcRouteEtaMs({ distanceM: d, profile: pf });
    info.innerHTML = renderDock('<span>⏱ <b>≈ ' + HikeMath.fmtDurationShort(quickH) + '</b></span><span><i>Računam visine…</i></span>');
    const n = Math.min(100, all.length), S = []; for (let i = 0; i < n; i++) S.push(all[Math.round(i * (all.length - 1) / Math.max(1, n - 1))]);
    el = await safeElev(S);
    if (my !== token || navState.rPts.length < 2 || !navState.rSegs.length) return;
  }
  if (!el) {
    const h = HikeMath.calcRouteEtaMs({ distanceM: d, profile: pf }); navState.routeEstMs = h;
    info.innerHTML = renderDock('<span>⏱ <b>≈ ' + HikeMath.fmtDurationShort(h) + '</b></span><span>Zračno: <b>' + fmtD(dist(a, b)) + '</b></span>');
    return;
  }
  const [up, dn] = asc(el), h = HikeMath.calcRouteEtaMs({ distanceM: d, ascentM: up, profile: pf }); navState.routeEstMs = h;
  info.innerHTML = renderDock('<span>▲ <b>+' + Math.round(up) + ' m</b></span><span>▼ <b>−' + Math.round(dn) + ' m</b></span><span>⏱ <b>≈ ' + HikeMath.fmtDurationShort(h) + '</b></span>');
  drawProfile(el, d);
}

export async function routeSave() {
  const pf = (navState.rSegs[0] && navState.rSegs[0].prof) || navState.rtProfVal, pi = HikeMath.getRouteProfile(pf);
  const nm = navState.routeDestName
    ? pi.short + ' → ' + navState.routeDestName
    : pi.short + ' ' + new Date().toLocaleDateString() + ' ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const t = { id: 'trk' + Date.now(), name: nm, pts: navState.rSegs.flatMap(s => s.pts), turns: HikeMath.mergeSegmentTurns(navState.rSegs), date: Date.now(), prof: pf, estMs: navState.routeEstMs || null };
  await dbSet('tracks', t.id, t); trackCache[t.id] = t;
  const fm = $('rtFootMsg');
  if (fm) { fm.textContent = '✓ Spremljeno u Rute'; fm.classList.add('rtSaved'); }
  else info.innerHTML += '<br>✓ Spremljeno u Rute.';
}

export function routeExportGpx() {
  if (!navState.rSegs.length) return;
  const pf = (navState.rSegs[0] && navState.rSegs[0].prof) || navState.rtProfVal, pi = HikeMath.getRouteProfile(pf);
  const nm = navState.routeDestName ? pi.short + ' - ' + navState.routeDestName : 'Planirana ruta (' + pi.short + ')';
  const pts = navState.rSegs.flatMap(s => s.pts);
  const xml = HikeMath.buildRouteGpxXml(nm, pts, pi.label);
  const slug = nm.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'planirana-ruta';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([xml], { type: 'application/gpx+xml' }));
  a.download = slug + '.gpx';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  const fm = $('rtFootMsg');
  if (fm) { fm.textContent = '✓ GPX izvezen'; fm.classList.add('rtSaved'); }
}
