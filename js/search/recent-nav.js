// ViaPeak — Recent Search Places, Overlay Closing & Map Jump Navigation (Nivo 1)
import {
  RECENT_PLACES_KEY,
  searchState,
  parseSearchCoord,
  abortSearchRequests
} from './state.js';
import { norm } from './text.js';

export function loadRecentPlaces() {
  try {
    const arr = JSON.parse(localStorage.getItem(RECENT_PLACES_KEY) || '[]');
    if (!Array.isArray(arr)) return [];
    const out = [];
    for (let i = 0; i < arr.length; i++) {
      const x = arr[i];
      if (!x || !x.name) continue;
      const c = parseSearchCoord(x);
      if (!c) continue;
      out.push({ ...x, lat: c.lat, lng: c.lng });
    }
    return out;
  } catch (e) { return []; }
}

export function saveRecentPlace(ll, name, sub) {
  if (!ll || !name) return;
  const cleanName = String(name).trim();
  if (!cleanName || /^(koordinate|coordinates)\b/i.test(cleanName)) return;
  const c = parseSearchCoord(ll);
  if (!c) return;
  const lat = c.lat, lng = c.lng;
  const nn = norm(cleanName);
  const cleanSub = String(sub || '').replace(/^↺\s*(Nedavno|Recent)\s*·\s*/i, '').trim();
  const list = loadRecentPlaces().filter(x => !(norm(x.name) === nn && Math.abs(x.lat - lat) < 0.002 && Math.abs(x.lng - lng) < 0.002));
  list.unshift({ name: cleanName, sub: cleanSub, lat, lng, t: Date.now() });
  try { localStorage.setItem(RECENT_PLACES_KEY, JSON.stringify(list.slice(0, 6))); } catch (e) {}
}

export function syncSearchClearBtn() {
  const wrap = $('qWrap'), q = $('q');
  if (wrap && q) wrap.classList.toggle('has-val', q.value.length > 0);
}

export function closeSearch() {
  abortSearchRequests();
  gActiveQuickCat = '';
  const sb = $('sb'), srEl = $('sr'), qEl = $('q');
  if (sb) { sb.style.display = 'none'; sb.classList.remove('g-open'); }
  if (srEl) srEl.innerHTML = '';
  if (qEl) { qEl.value = ''; try { qEl.blur(); } catch (e) {} }
  syncSearchClearBtn();
}

export function clearSearchPulse() {
  if (searchState.pulseTimer) { clearTimeout(searchState.pulseTimer); searchState.pulseTimer = 0; }
  if (searchState.pulseLayer) {
    try { if (map && map.hasLayer && map.hasLayer(searchState.pulseLayer)) map.removeLayer(searchState.pulseLayer); } catch (e) {}
    searchState.pulseLayer = null;
  }
}

export function gPickSearchRow(el, idx) {
  let c = null, name = '', sub = '';
  if (el && el.dataset && el.dataset.lat !== undefined && el.dataset.lng !== undefined) {
    c = parseSearchCoord({ lat: el.dataset.lat, lng: el.dataset.lng });
    name = el.dataset.name || '';
    sub = el.dataset.sub || '';
  }
  if (!c && typeof idx === 'number' && Array.isArray(searchState.sr) && searchState.sr[idx]) {
    const it = searchState.sr[idx];
    c = parseSearchCoord(it.ll || it);
    if (!name) name = it.name || '';
    if (!sub) sub = it.sub || '';
  }
  if (!c) return;
  goTo(globalThis.L.latLng(c.lat, c.lng), name, sub);
}

export function goTo(ll, name, sub) {
  const c = parseSearchCoord(ll);
  if (!c) return;
  const safeLL = globalThis.L.latLng(c.lat, c.lng);
  if (name) saveRecentPlace(safeLL, name, sub);

  // Close search and any open menu/sheet so no invisible overlay blocks the map
  closeSearch();
  if ($('gMenu') && $('gMenu').classList.contains('on') && typeof gMenuClose === 'function') gMenuClose();
  if ($('sheet') && $('sheet').style.display === 'block' && typeof sheet === 'function') sheet();

  // Disengage GPS follow, Heading-Up, compass rAF, and car-nav camera auto-resume before moving camera
  locLock = false;
  if (typeof follow !== 'undefined') follow = false;
  if (typeof gReleaseCompassBearingLock === 'function') gReleaseCompassBearingLock();
  if (typeof hdgRaf !== 'undefined' && hdgRaf) { cancelAnimationFrame(hdgRaf); hdgRaf = 0; }
  if (typeof gCarNavResumeTimer !== 'undefined' && gCarNavResumeTimer) {
    clearTimeout(gCarNavResumeTimer);
    gCarNavResumeTimer = null;
  }

  gSnapMk = null;
  searchState.lastPlace = name ? { ll: safeLL, name } : null;

  // Move camera cleanly with validated zoom, stopped prior transitions, and zeroed navigation padding
  const curZ = map && typeof map.getZoom === 'function' ? Number(map.getZoom()) : 14;
  const targetZ = Number.isFinite(curZ) ? Math.max(curZ, 14) : 14;
  gViewAtCross(safeLL, targetZ, false, {
    cancelPrev: true,
    padding: { top: 0, bottom: 0, left: 0, right: 0 }
  });

  // Ensure WebGL canvas resizes cleanly after closing search overlay & mobile virtual keyboard
  if (map && typeof map.invalidateSize === 'function') {
    map.invalidateSize();
    setTimeout(() => {
      try {
        map.invalidateSize();
        if (map._ml && typeof map._ml.triggerRepaint === 'function') map._ml.triggerRepaint();
      } catch (e) {}
    }, 180);
  }

  clearSearchPulse();
  try {
    const f = globalThis.L.circleMarker(safeLL, { radius: 16, color: '#d9702a', weight: 3, fill: false }).addTo(map);
    searchState.pulseLayer = f;
    searchState.pulseTimer = setTimeout(() => {
      searchState.pulseTimer = 0;
      if (searchState.pulseLayer === f) searchState.pulseLayer = null;
      try { if (map && map.hasLayer && map.hasLayer(f)) map.removeLayer(f); } catch (e) {}
    }, 3000);
  } catch (e) {}

  if (typeof gSyncSmartLocBtn === 'function') gSyncSmartLocBtn();
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}
