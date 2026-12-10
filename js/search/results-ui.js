// ViaPeak — Search Results UI, Offline Instant Matches & Quick Suggestions (Nivo 2)
import {
  searchState,
  parseSearchCoord,
  refPt,
  abortSearchRequests
} from './state.js';
import {
  norm,
  kindLabel
} from './text.js';
import {
  loadRecentPlaces,
  syncSearchClearBtn
} from './recent-nav.js';
import { localSearch } from './local-index.js';

export function gClearSearchInput() {
  abortSearchRequests();
  gActiveQuickCat = '';
  $('q').value = '';
  syncSearchClearBtn();
  renderQuickSuggest();
  gSearchRenderFocus();
  if (gTouchMode) { try { $('q').focus(); } catch (e) {} }
}

export function instantOfflineMatches(toks, cats, ref) {
  const out = localSearch(toks, cats, ref);
  const pureCat = cats.length > 0 && toks.length === 0;
  const catVals = cats.map(([, v]) => new RegExp('^(' + v + ')$'));
  const matchesToks = (textNorm) => {
    if (!toks.length) return true;
    const words = textNorm.split(/[^a-z0-9]+/).filter(Boolean);
    return toks.some(t => textNorm.includes(t) || (t.length >= 5 && words.some(w => Math.abs(w.length - t.length) <= 1 && globalThis.HikeMath.isEditDistanceOne(t, w))));
  };
  const MK_CAT_OSM = {
    peak: 'peak', shelter: 'alpine_hut', water: 'spring', view: 'viewpoint',
    camp: 'camp_site', parking: 'parking', food: 'restaurant', bed: 'hotel', cave: 'cave_entrance', aid: 'hospital'
  };
  // 1) User saved markers (MK) — instant offline & boosted (including matching pure category!)
  for (const m of MK) {
    const mc = parseSearchCoord(m);
    if (!mc) continue;
    const cat = catOf(m.cat);
    if (pureCat) {
      const mapped = MK_CAT_OSM[m.cat] || '';
      if (!mapped || !catVals.some(re => re.test(mapped))) continue;
    } else {
      const hay = norm(m.name + ' ' + (m.note || '') + ' ' + (cat ? cat.n : ''));
      if (!matchesToks(hay)) continue;
    }
    out.push({
      name: m.name,
      sub: '📍 Marker · ' + (cat ? cat.n : 'Tačka') + (m.alt != null ? ' · ' + Math.round(m.alt) + ' m' : '') + (m.note ? ' · ' + m.note : ''),
      kind: MK_CAT_OSM[m.cat] || 'marker',
      isMarker: true,
      ll: globalThis.L.latLng(mc.lat, mc.lng)
    });
  }
  // 2) Recent places history
  if (!pureCat && toks.length) {
    for (const rp of loadRecentPlaces()) {
      const rc = parseSearchCoord(rp);
      if (!rc) continue;
      if (matchesToks(norm(rp.name + ' ' + (rp.sub || '')))) {
        out.push({ name: rp.name, sub: '↺ Nedavno' + (rp.sub ? ' · ' + rp.sub : ''), kind: 'locality', ll: globalThis.L.latLng(rc.lat, rc.lng) });
      }
    }
  }
  return out;
}

export function renderSearchRow(r, i, ref, anchorInfo) {
  const c = parseSearchCoord(r && (r.ll || r));
  if (!c) return '';
  const showAnchorDist = anchorInfo && r.anchorDistM != null && anchorInfo.farFromUser;
  const distTxt = fmtD(showAnchorDist ? r.anchorDistM : (r.dist != null ? r.dist : r.d));
  const brgTxt = showAnchorDist ? ('od ' + anchorInfo.shortName) : brg(bearing(ref, { lat: c.lat, lng: c.lng }));
  return '<div class="item" data-lat="' + c.lat + '" data-lng="' + c.lng + '" data-name="' + esc(r.name || '') + '" data-sub="' + esc(r.sub || '') + '" onclick="gPickSearchRow(this,' + i + ')"><span><b>' + esc(r.name) + '</b><br><small>' + esc(r.sub || '') + '</small></span><span class="srMeta"><b>' + distTxt + '</b><small class="srBrg">' + esc(brgTxt) + '</small></span></div>';
}

export function renderQuickSuggest() {
  const out = $('sr');
  if (!out) return;
  const ref = refPt();
  const recents = loadRecentPlaces().slice(0, 3).map(rp => ({
    name: rp.name, sub: '↺ Nedavno' + (rp.sub ? ' · ' + rp.sub : ''), ll: globalThis.L.latLng(rp.lat, rp.lng), d: dist(ref, rp)
  }));
  const seenKey = new Set(recents.map(r => norm(r.name)));
  const nearMk = MK.map(m => {
    const mc = parseSearchCoord(m);
    if (!mc) return null;
    return { name: m.name, sub: '📍 Marker · ' + catOf(m.cat).n, ll: globalThis.L.latLng(mc.lat, mc.lng), d: dist(ref, mc) };
  }).filter(r => r && !seenKey.has(norm(r.name))).sort((a, b) => a.d - b.d).slice(0, 4);
  nearMk.forEach(r => seenKey.add(norm(r.name)));
  const nearPl = (searchState.PL || []).map(p => {
    const pc = parseSearchCoord({ lat: p.a, lon: p.o });
    if (!pc) return null;
    return { name: p.n, sub: (kindLabel(p.k) || p.k) + (p.e ? ' · ' + p.e + ' m' : ''), ll: globalThis.L.latLng(pc.lat, pc.lng), d: dist(ref, pc) };
  }).filter(r => r && !seenKey.has(norm(r.name))).sort((a, b) => a.d - b.d).slice(0, 6);
  const combined = recents.concat(nearMk, nearPl);
  searchState.sr = combined;
  if (!combined.length) {
    out.innerHTML = '<small>Upiši naziv mjesta, koordinate ili izaberi kategoriju iznad (npr. Vrhovi, Pl. dom, Izvori).</small>';
    return;
  }
  const hdr = recents.length ? 'Nedavno i prijedlozi u blizini' : 'Prijedlozi u blizini';
  out.innerHTML = '<small>' + hdr + '</small>' + combined.map((r, i) => renderSearchRow(r, i, ref, null)).join('');
}
