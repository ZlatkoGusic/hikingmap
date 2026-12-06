// Hiking mapa — Alpska Topo WebGL/GPU Layer (MapLibre GL JS + Terrarium DEM + maplibre-contour)
// Powered by GPU style specification built in HikeMath.buildAlpTopoMapLibreStyle (skripta_v6.py palette)
const alptopo = L.baseLayer('alptopo', {
  id: 'alptopo',
  maxZoom: 19,
  attribution: '© OpenFreeMap · © OpenStreetMap · © Mapzen Terrain'
});

// Clean up obsolete Leaflet CPU rendered-tile cache from earlier versions so mobile storage stays lean
async function gAtClearPersistentRenderedCache() {
  if (!('caches' in window)) return;
  try { await caches.delete('hike-alptopo-rendered-v1'); } catch (e) {}
}
try { gAtClearPersistentRenderedCache(); } catch (e) {}
