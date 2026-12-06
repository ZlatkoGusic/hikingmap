// ViaPeak — Alpska Topo WebGL/GPU Layer (MapLibre GL JS + Terrarium DEM + maplibre-contour)
// Base layer `alptopo` is initialized as the default map layer in js/app-core.js.
// Powered by GPU style specification built in HikeMath.buildAlpTopoMapLibreStyle (skripta_v6.py palette)

// Clean up obsolete Leaflet CPU rendered-tile cache from earlier versions so mobile storage stays lean
async function gAtClearPersistentRenderedCache() {
  if (!('caches' in window)) return;
  try { await caches.delete('hike-alptopo-rendered-v1'); } catch (e) {}
}
try { gAtClearPersistentRenderedCache(); } catch (e) {}
