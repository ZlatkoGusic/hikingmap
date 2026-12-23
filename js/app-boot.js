// ViaPeak — Final App Boot Sequence (runs after all modules load)
if ("serviceWorker" in navigator && location.protocol.startsWith("http") && !(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform())) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
try {
  if (navigator.storage && typeof navigator.storage.persist === 'function') {
    navigator.storage.persist().catch(() => {});
  }
} catch (e) {}
startWatch();

setInterval(gTickHud, 1000); gTickHud();

let gFsTried = false;
function gIsFs() { return !!(document.fullscreenElement || document.webkitFullscreenElement || window.matchMedia('(display-mode: standalone)').matches || navigator.standalone); }
function gCanFs() { const el = document.documentElement; return !!(el.requestFullscreen || el.webkitRequestFullscreen); }
function gToggleFs(forceOn) {
  try {
    const el = document.documentElement;
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      if (forceOn) return;
      (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    } else if (el.requestFullscreen) {
      el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    } else if (el.webkitRequestFullscreen) {
      el.webkitRequestFullscreen();
    }
  } catch (e) {}
}
const gRefit = () => { map.invalidateSize(); if (locLock && me && !(map.isTerrainTransitioning && map.isTerrainTransitioning())) centerOnMe(map.getZoom(), false); updScale(); if (lastProfData && prof.style.display !== 'none' && $('ip').style.display !== 'none') drawProfile(lastProfData.el, lastProfData.totalDistM); };
document.addEventListener('fullscreenchange', () => setTimeout(gRefit, 120));
document.addEventListener('webkitfullscreenchange', () => setTimeout(gRefit, 120));
addEventListener('resize', () => setTimeout(gRefit, 120));
$('gDeck').addEventListener('click', () => {
  if (mapRot && !oriOn) compassListen();
  if (!gFsTried && !gIsFs() && gCanFs()) { gFsTried = true; gToggleFs(true); }
});
$('gDeck').addEventListener('touchend', () => {
  if (mapRot && !oriOn) compassListen();
}, { passive: true });
try { setMapRot(true); } catch (e) {}
gApplyTheme(gThemeId, false);
gSetTouchMode(gTouchMode, true);
setTimeout(gRefit, 180);
