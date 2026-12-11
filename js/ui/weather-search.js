// ViaPeak — 5-Day Weather Location Search, Dropdown Selection & My Location Handler (Level 5)
import { uiState, gCrossLatLng } from './state.js';
import { wxFetch, wxResolvePlace } from './weather-open.js';

export function wxCloseSearchDrop() {
  const res = $('wxRes');
  if (res) res.classList.remove('on');
}

export function wxClearSearch() {
  const q = $('wxQ'), clr = $('wxSearchClr');
  if (q) { q.value = ''; q.focus(); }
  if (clr) clr.classList.remove('on');
  uiState.gWxSearchItems = [];
  wxCloseSearchDrop();
}

export function wxApplyLocation(lat, lng, label, prefix = '📍', resolveReverse = false) {
  wxCloseSearchDrop();
  const c = (typeof HikeMath !== 'undefined' && typeof HikeMath.parseSafeSearchCoord === 'function')
    ? HikeMath.parseSafeSearchCoord({ lat, lng })
    : { lat: parseFloat(lat), lng: parseFloat(lng) };
  if (!c || !Number.isFinite(c.lat) || !Number.isFinite(c.lng) || c.lat < -90 || c.lat > 90 || c.lng < -180 || c.lng > 180) return;
  const pt = { lat: c.lat, lng: c.lng };
  const cleanLabel = (label || '').trim();
  const locEl = $('wxLoc');
  uiState.gWxPlaceReqId++;
  if (locEl) {
    const txt = cleanLabel || `${pt.lat.toFixed(3)}, ${pt.lng.toFixed(3)}`;
    locEl.textContent = `${prefix} ${txt}`;
    locEl.title = `${txt} (${pt.lat.toFixed(4)}, ${pt.lng.toFixed(4)})`;
  }
  if (resolveReverse) {
    wxResolvePlace(pt.lat, pt.lng, uiState.gWxPlaceReqId, cleanLabel, prefix);
  }
  wxFetch(pt.lat, pt.lng);
}

export function wxUseMyLoc() {
  const q = $('wxQ'), clr = $('wxSearchClr');
  if (q) q.value = '';
  if (clr) clr.classList.remove('on');
  const pt = me || gCrossLatLng();
  wxApplyLocation(pt.lat, pt.lng, '', me ? '📍' : '🎯', true);
}

export function wxPickSearch(idx) {
  const it = uiState.gWxSearchItems[idx];
  if (!it) return;
  const q = $('wxQ'), clr = $('wxSearchClr');
  if (q) { q.value = it.name; q.blur(); }
  if (clr) clr.classList.add('on');
  const display = it.sub
    ? (it.ele != null ? `${it.name}, ${it.sub} · ${it.ele} m` : `${it.name}, ${it.sub}`)
    : (it.ele != null ? `${it.name} · ${it.ele} m` : it.name);
  wxApplyLocation(it.lat, it.lng, display, '📍', false);
}

export async function wxRunSearch(rawQ) {
  const q = String(rawQ || '').trim();
  const resEl = $('wxRes');
  if (!resEl || !uiState.gWxOn) return;
  if (q.length < 2) {
    uiState.gWxSearchItems = [];
    resEl.classList.remove('on');
    return;
  }
  // Support direct coordinate paste like "43.704, 18.257"
  const coord = HikeMath.parseCoordinateQuery(q);
  if (coord) {
    uiState.gWxSearchItems = [{ name: `${coord.lat.toFixed(4)}, ${coord.lng.toFixed(4)}`, sub: 'Koordinate', lat: coord.lat, lng: coord.lng, ele: null, badge: '🎯' }];
    resEl.innerHTML = `<button type="button" class="wxResItem" onclick="wxPickSearch(0)"><span class="wxResIco">🎯</span><span class="wxResTxt"><span class="wxResNm">${esc(uiState.gWxSearchItems[0].name)}</span><span class="wxResSub">Koordinate</span></span></button>`;
    resEl.classList.add('on');
    return;
  }
  const seq = ++uiState.gWxSearchSeq;
  resEl.innerHTML = '<div class="wxResEmpty">Tražim lokaciju…</div>';
  resEl.classList.add('on');
  const fetchT = (url, ms) => {
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), ms || 4500);
    return fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } }).finally(() => clearTimeout(t));
  };
  let omList = [], nomList = [];
  try {
    const r = await fetchT(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8&language=bs&format=json`, 4500);
    if (r && r.ok) {
      const j = await r.json();
      if (j && Array.isArray(j.results)) omList = j.results;
    }
  } catch (e) {}
  if (seq !== uiState.gWxSearchSeq || !uiState.gWxOn) return;
  if (omList.length < 2) {
    try {
      const r2 = await fetchT(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&q=${encodeURIComponent(q)}&limit=5&accept-language=bs,hr,sr-Latn,en`, 4500);
      if (r2 && r2.ok) {
        const j2 = await r2.json();
        if (Array.isArray(j2)) nomList = j2;
      }
    } catch (e) {}
  }
  if (seq !== uiState.gWxSearchSeq || !uiState.gWxOn) return;
  const items = HikeMath.formatWeatherSearchResults({
    query: q,
    markers: typeof MK !== 'undefined' ? MK : [],
    openMeteo: omList,
    nominatim: nomList
  });
  uiState.gWxSearchItems = items;
  if (!items.length) {
    resEl.innerHTML = '<div class="wxResEmpty">Nema pronađenih mjesta.</div>';
    resEl.classList.add('on');
    return;
  }
  resEl.innerHTML = items.map((it, i) =>
    `<button type="button" class="wxResItem" onclick="wxPickSearch(${i})"><span class="wxResIco">${it.badge}</span><span class="wxResTxt"><span class="wxResNm">${esc(it.name)}</span>${it.sub ? `<span class="wxResSub">${esc(it.sub)}</span>` : ''}</span>${it.ele != null ? `<span class="wxResEle">${it.ele} m</span>` : ''}</button>`
  ).join('');
  resEl.classList.add('on');
}

export function wxOnSearchInput(val) {
  const clr = $('wxSearchClr');
  if (clr) clr.classList.toggle('on', String(val || '').length > 0);
  if (uiState.gWxSearchTimer) clearTimeout(uiState.gWxSearchTimer);
  const q = String(val || '').trim();
  if (q.length < 2) { wxCloseSearchDrop(); return; }
  uiState.gWxSearchTimer = setTimeout(() => { wxRunSearch(q); }, 260);
}

export function wxOnSearchKey(e) {
  if (e.key === 'Enter') {
    e.preventDefault();
    if (uiState.gWxSearchTimer) { clearTimeout(uiState.gWxSearchTimer); uiState.gWxSearchTimer = null; }
    if (uiState.gWxSearchItems.length && $('wxRes') && $('wxRes').classList.contains('on')) {
      wxPickSearch(0);
    } else {
      wxRunSearch(e.target.value);
    }
  } else if (e.key === 'Escape') {
    wxCloseSearchDrop();
    e.target.blur();
  }
}
