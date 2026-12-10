// ViaPeak — 2.5D Horizon 2D map sight-cone, pin sync, auto-framing & zoom controls (Nivo 1)
import { hz, gHorizSyncFitBtn, gHorizSyncCompBtn } from './state.js';

let _onDraw = null;

export function gHorizBindMapSyncHandlers(handlers = {}) {
  _onDraw = typeof handlers.onDraw === 'function' ? handlers.onDraw : null;
}

export function gHorizSyncMap(force = false) {
  if (!hz.on || !hz.obs) return;
  const now = Date.now();
  if (!force && now - hz.mapSyncAt < 75) return;
  hz.mapSyncAt = now;
  const L = globalThis.L;
  const hm = globalThis.HikeMath;
  if (!hz.layer) hz.layer = L.layerGroup().addTo(map);
  hz.layer.clearLayers();

  const obs = hz.obs;
  const reachM = hm.calcHorizonViewReachM(hz.profile, hz.targets, hz.az, hz.fov);
  hz.lastReachM = reachM;
  const half = hz.fov / 2;
  const conePts = [[obs.lat, obs.lng]];
  for (let a = -half; a <= half; a += half / 6) {
    const pt = hm.destinationPoint(obs.lat, obs.lng, reachM, hz.az + a);
    conePts.push([pt.lat, pt.lng]);
  }
  conePts.push([obs.lat, obs.lng]);
  L.polygon(conePts, {
    color: '#0284c7', weight: 1.8, opacity: 0.84,
    fillColor: '#0ea5e9', fillOpacity: 0.19, interactive: false
  }).addTo(hz.layer);

  // Center sighting ray extending strictly to visible horizon reach
  const rayEnd = hm.destinationPoint(obs.lat, obs.lng, reachM, hz.az);
  L.polyline([[obs.lat, obs.lng], [rayEnd.lat, rayEnd.lng]], {
    color: '#fbbf24', weight: 1.5, opacity: 0.62, dashArray: '4 6', interactive: false
  }).addTo(hz.layer);

  // Strictly visible targets ONLY on the 2D map (up to 60 clickable dots across 360°)
  const mapPins = hz.targets.filter(t => t.visible).slice(0, 60);
  for (let i = 0; i < mapPins.length; i++) {
    const t = mapPins[i];
    const isL = hz.locked && t.name === hz.locked.name && Math.abs(t.azDeg - hz.locked.azDeg) < 0.5;
    if (isL) continue;
    const mk = L.circleMarker([t.lat, t.lng], {
      radius: hz.mode === 'mountains' ? 5.2 : 4.2,
      color: '#0b1218', weight: 1.4,
      fillColor: hz.mode === 'mountains' ? '#f59e0b' : '#9ad67f',
      fillOpacity: 0.88
    }).addTo(hz.layer);
    mk.on('click', () => {
      hz.followComp = false;
      hz.az = t.azDeg;
      hz.pitchOff = 0;
      gHorizSyncCompBtn();
      if (typeof _onDraw === 'function') _onDraw(true);
    });
  }

  // Highlighted locked target + bright sightline
  if (hz.locked) {
    L.polyline([[obs.lat, obs.lng], [hz.locked.lat, hz.locked.lng]], {
      color: '#fbbf24', weight: 2.6, opacity: 0.94, dashArray: '6 5', interactive: false
    }).addTo(hz.layer);
    L.circleMarker([hz.locked.lat, hz.locked.lng], {
      radius: 7.5, color: '#0b1218', weight: 2,
      fillColor: '#fbbf24', fillOpacity: 0.98, interactive: false
    }).addTo(hz.layer);
  }

  // Observer point dot
  L.circleMarker([obs.lat, obs.lng], {
    radius: 6.5, color: '#ffffff', weight: 2.2,
    fillColor: '#0ea5e9', fillOpacity: 1, interactive: false
  }).addTo(hz.layer);

  if (force && !hz.mapManualZoom) gHorizFrameMap();
}

export function gHorizFrameMap() {
  if (!hz.on || !hz.obs) return;
  const L = globalThis.L;
  const hm = globalThis.HikeMath;
  const sz = map.getSize();
  const mapW = sz.x || 360, mapH = sz.y || 640;
  const obs = hz.obs;
  const reachM = hm.calcHorizonViewReachM(hz.profile, hz.targets, hz.az, hz.fov);
  hz.lastReachM = reachM;
  const half = hz.fov / 2;

  // Bounding points of the unobstructed sight cone + locked target
  const pts = [
    L.latLng(obs.lat, obs.lng),
    (() => { const p = hm.destinationPoint(obs.lat, obs.lng, reachM, hz.az - half); return L.latLng(p.lat, p.lng); })(),
    (() => { const p = hm.destinationPoint(obs.lat, obs.lng, reachM, hz.az); return L.latLng(p.lat, p.lng); })(),
    (() => { const p = hm.destinationPoint(obs.lat, obs.lng, reachM, hz.az + half); return L.latLng(p.lat, p.lng); })()
  ];
  if (hz.locked && hz.locked.visible) {
    pts.push(L.latLng(hz.locked.lat, hz.locked.lng));
  }

  // Visible bottom 44% map pane bounds (y: 58%..96%, x: 7%..86% leaving room for right +/- zoom buttons)
  const visTop = mapH * 0.585;
  const visBot = mapH * 0.96;
  const visLeft = mapW * 0.06;
  const visRight = mapW * 0.85;
  const visW = Math.max(80, visRight - visLeft);
  const visH = Math.max(80, visBot - visTop);
  const visCenterX = (visLeft + visRight) * 0.5;
  const visCenterY = (visTop + visBot) * 0.5;

  const refZ = 10;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const px = map.project(pts[i], refZ);
    if (px.x < minX) minX = px.x;
    if (px.x > maxX) maxX = px.x;
    if (px.y < minY) minY = px.y;
    if (px.y > maxY) maxY = px.y;
  }
  const spanX = Math.max(18, maxX - minX);
  const spanY = Math.max(18, maxY - minY);
  const scale = Math.min(visW / spanX, visH / spanY);
  const z = Math.max(7.2, Math.min(13.2, refZ + Math.log2(scale)));

  // Place bounding box midpoint directly at (visCenterX, visCenterY) inside the visible bottom 44% map pane
  const midLL = map.unproject(L.point((minX + maxX) * 0.5, (minY + maxY) * 0.5), refZ);
  const midAtZ = map.project(midLL, z);
  const dx = visCenterX - mapW * 0.5;
  const dy = visCenterY - mapH * 0.5;
  const centerLL = map.unproject(L.point(midAtZ.x - dx, midAtZ.y - dy), z);
  hz.lastFrameAz = hz.az;
  hz.framingMap = true;
  try { map.setView(centerLL, z, { animate: false }); } finally { hz.framingMap = false; }
}

export function gHorizMapZoom(dir) {
  if (!hz.on) return;
  const L = globalThis.L;
  if (dir === 0) {
    hz.mapManualZoom = false;
    gHorizSyncFitBtn();
    gHorizFrameMap();
    return;
  }
  hz.mapManualZoom = true;
  gHorizSyncFitBtn();
  const sz = map.getSize();
  const mapW = sz.x || 360, mapH = sz.y || 640;
  const visCenter = L.point(mapW * 0.5, mapH * 0.77);
  const anchorLL = map.containerPointToLatLng(visCenter);
  const curZ = map.getZoom();
  const nextZ = Math.max(7, Math.min(16, curZ + (dir > 0 ? 1 : -1)));
  if (Math.abs(nextZ - curZ) < 0.05) return;
  const pAtNext = map.project(anchorLL, nextZ);
  const dy = visCenter.y - mapH * 0.5;
  const nextCenter = map.unproject(L.point(pAtNext.x, pAtNext.y - dy), nextZ);
  hz.framingMap = true;
  try { map.setView(nextCenter, nextZ, { animate: false }); } finally { hz.framingMap = false; }
}
