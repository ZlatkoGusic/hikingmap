// ViaPeak — Live Search Orchestration, Quick Category Search & Input Listeners (Nivo 3)
import {
  searchState,
  parseSearchCoord,
  refPt,
  cached,
  ok,
  abortSearchRequests
} from './state.js';
import {
  norm,
  parseQ
} from './text.js';
import {
  syncSearchClearBtn,
  goTo
} from './recent-nav.js';
import { ckey } from './local-index.js';
import {
  overpass,
  photon,
  nominatim,
  finalize
} from './providers.js';
import {
  instantOfflineMatches,
  renderSearchRow,
  renderQuickSuggest
} from './results-ui.js';
import { t, getLang } from '../core/i18n.js';

function quickDisplayTerm(term) {
  const lang = getLang();
  if (lang !== 'en') return term;
  const hm = globalThis.HikeMath;
  const list = hm && hm.getSearchQuickCats ? hm.getSearchQuickCats('en') : null;
  const hit = list && list.find(x => x.term === term);
  return hit ? hit.label.toLowerCase() : term;
}

export function gQuickSearch(term) {
  const tog = globalThis.HikeMath.resolveQuickCatToggle(gActiveQuickCat, term);
  gActiveQuickCat = tog.nextCat;
  if (!tog.active) {
    abortSearchRequests();
    $('q').value = '';
    syncSearchClearBtn();
    renderQuickSuggest();
    if (!gTouchMode) {
      gSearchZone = 'cats';
      gSheetIdx = 0;
    }
    gSearchRenderFocus();
    return;
  }
  if (term === '__marks__') {
    abortSearchRequests();
    const ref = refPt();
    const hm = globalThis.HikeMath;
    const lang = getLang();
    const nearMk = MK.map(m => {
      const mc = parseSearchCoord(m);
      if (!mc) return null;
      const catLbl = hm && hm.getMarkerCategoryLabel ? hm.getMarkerCategoryLabel(m.cat, lang) : catOf(m.cat).n;
      return { name: m.name, sub: t('srch.markerPrefix') + catLbl, ll: globalThis.L.latLng(mc.lat, mc.lng), d: dist(ref, mc) };
    }).filter(Boolean).sort((a, b) => a.d - b.d);
    searchState.sr = nearMk;
    $('q').value = '';
    syncSearchClearBtn();
    $('sr').innerHTML = nearMk.length
      ? '<small>' + esc(t('srch.savedMarkers', { n: nearMk.length })) + '</small>' + nearMk.map((r, i) => renderSearchRow(r, i, ref, null)).join('')
      : '<small>' + esc(t('srch.noSavedMarkers')) + '</small>';
    if (!gTouchMode) {
      gSearchPrevZone = 'cats';
      gSearchZone = nearMk.length ? 'sr' : 'cats';
      gSheetIdx = 0;
      gSearchRenderFocus();
    } else {
      try { $('q').blur(); } catch (e) {}
      gSearchRenderFocus();
    }
    return;
  }
  const dispTerm = quickDisplayTerm(term);
  $('q').value = dispTerm;
  syncSearchClearBtn();
  runSearch(dispTerm, true);
  if (gTouchMode) {
    try { $('q').blur(); } catch (e) {}
    gSearchRenderFocus();
  } else {
    gSearchPrevZone = 'cats';
    gSearchZone = 'sr';
    gSheetIdx = 0;
    gSearchRenderFocus();
  }
}

export function runSearch(q, enter) {
  const id = abortSearchRequests(false), out = $('sr');
  q = q.trim();
  syncSearchClearBtn();
  if (q.length < 2) { renderQuickSuggest(); return; }
  const ref = refPt();
  const parsedCoord = globalThis.HikeMath.parseCoordinateQuery(q);
  if (parsedCoord) {
    const pc = parseSearchCoord(parsedCoord);
    if (pc) {
      const ll = globalThis.L.latLng(pc.lat, pc.lng);
      const dM = dist(ref, ll);
      searchState.sr = [{ ll, name: t('srch.coordsName', { fmt: parsedCoord.formatted }), sub: fmtD(dM) + ' · ' + brg(bearing(ref, ll)), dist: dM }];
      out.innerHTML = '<small>' + esc(t('srch.coordsHdr')) + '</small>' +
        '<div class="item" data-lat="' + pc.lat + '" data-lng="' + pc.lng + '" data-name="" data-sub="" onclick="gPickSearchRow(this,0)"><span><b>' + esc(t('srch.coordsGoTo', { fmt: parsedCoord.formatted })) + '</b><br><small>' + esc(t('srch.coordsJump')) + '</small></span><span class="srMeta"><b>' + fmtD(dM) + '</b><small class="srBrg">' + brg(bearing(ref, ll)) + '</small></span></div>';
      if (enter) goTo(ll);
      return;
    }
  }
  const langTag = getLang();
  const { toks, cats } = parseQ(q), rk = langTag + '|' + ref.lat.toFixed(2) + ',' + ref.lng.toFixed(2);
  const local = instantOfflineMatches(toks, cats, ref), covered = searchState.CELLS.has(ckey(ref.lat, ref.lng));
  const pureCat = cats.length > 0 && toks.length === 0;
  const isCombo = globalThis.HikeMath.shouldRunComboAnchorSearch(cats, toks);
  const plan = cats.length ? globalThis.HikeMath.getCategorySearchPlan(cats) : null;
  let all = local.slice(), pend = 1, total = 0, errs = 0, nomDone = false, anchorInfo = null;
  const show = () => {
    if (id !== searchState.runId) return;
    const res = finalize(all, toks, ref, { pureCat, hasAnchor: !!anchorInfo, limit: pureCat ? 30 : 25 });
    searchState.sr = res;
    if (!pend && !nomDone && !pureCat && !isCombo && navigator.onLine && (res.length === 0 || (enter && res.length < 4))) {
      nomDone = true;
      run(cached('n|' + norm(q) + rk, () => nominatim(q, ref)));
    }
    const hdrTxt = anchorInfo
      ? t('srch.hdrNearAnchor', { name: anchorInfo.name })
      : (pureCat
        ? t('srch.hdrNearPure', { ref: ref === me ? t('srch.refMyLoc') : t('srch.refMapCenter'), rad: plan && plan.targetRadiusM ? t('srch.withinKm', { km: Math.round(plan.targetRadiusM / 1000) }) : '' })
        : t('srch.hdrBest', { ref: ref === me ? t('srch.refNearYou') : t('srch.refMapCenter') }));
    out.innerHTML =
      (res.length ? '<small>' + esc(hdrTxt) + '</small>' : pend ? '<small>' + esc(t('srch.searching')) + '</small>' : '') +
      (res.length ? res.map((r, i) => renderSearchRow(r, i, ref, anchorInfo)).join('')
        : pend ? '' : (total > 0 && errs >= total)
          ? esc(navigator.onLine ? t('srch.errOnline') : t('srch.errOffline'))
          : esc(t('srch.noResults'))) +
      (pend && res.length ? '<small>' + esc(t('srch.searchingMore')) + '</small>' : '');
    if (!gTouchMode) {
      gKbdRender();
      if (gSearchZone === 'sr' && res.length) {
        if (gSheetIdx >= res.length) gSheetIdx = Math.max(0, res.length - 1);
        gSheetHighlight(0);
      }
    }
  };
  const run = (p, onDone) => {
    pend++; total++;
    ok(p).then(r => {
      pend--;
      if (id !== searchState.runId) return;
      errs += r.err || 0;
      all = all.concat(r.v);
      show();
      if (onDone) onDone(r);
    });
  };
  if (!pureCat && !isCombo) {
    run(cached('p|' + norm(q) + rk, () => photon(q, ref)), r => {
      if (id !== searchState.runId) return;
      if (navigator.onLine && !nomDone && (r.err || !r.v.length || (enter && searchState.sr.length < 4))) {
        nomDone = true;
        run(cached('n|' + norm(q) + rk, () => nominatim(q, ref)));
        show();
      }
    });
  } else if (pureCat && enter && navigator.onLine && plan && plan.nomTag) {
    nomDone = true;
    run(cached('nc|' + plan.nomTag + rk, () => nominatim(plan.nomTag, ref, { boxDeg: plan.nomBoxDeg, expandBoxDeg: plan.expandBoxDeg, boundedOnly: true, isParking: plan.isParking })));
  }
  const startOp = async () => {
    if (id !== searchState.runId) return;
    if (!navigator.onLine) { pend--; show(); return; }

    // 1) Combo query: e.g. "parking Zenica", "planinarski dom Vlašić", "jezero Konjic"
    if (isCombo) {
      const placeQ = toks.join(' ');
      total++;
      // Find best anchor place from offline + Photon (and Nominatim fallback)
      let anchorPool = instantOfflineMatches(toks, [], ref);
      const phAnc = await ok(cached('pa|' + norm(placeQ) + rk, () => photon(placeQ, ref)));
      if (id !== searchState.runId) return;
      errs += phAnc.err || 0;
      anchorPool = anchorPool.concat(phAnc.v);
      let g = finalize(anchorPool, toks, ref, { pureCat: false, limit: 5 })[0];
      if (!g) {
        total++;
        const nomAnc = await ok(cached('na|' + norm(placeQ) + rk, () => nominatim(placeQ, ref)));
        if (id !== searchState.runId) return;
        errs += nomAnc.err || 0;
        g = finalize(nomAnc.v, toks, ref, { pureCat: false, limit: 5 })[0];
      }
      if (g) {
        const shortName = g.name.split('(')[0].trim().slice(0, 14);
        anchorInfo = { name: g.name, shortName, ll: g.ll, farFromUser: dist(ref, g.ll) > 8000 };
        const ark = langTag + '|' + g.ll.lat.toFixed(2) + ',' + g.ll.lng.toFixed(2);
        const tagResult = x => {
          const copy = { ...x, anchorDistM: dist(g.ll, x.ll) };
          if (!/(kod |near )/i.test(copy.sub || '')) copy.sub = (copy.sub ? copy.sub + ' · ' : '') + t('srch.nearAnchorTag', { name: g.name });
          return copy;
        };
        const jobs = [];
        jobs.push(ok(cached('oc|' + cats.join() + ark, () => overpass([], cats, g.ll))).then(res => {
          if (id !== searchState.runId) return;
          errs += res.err || 0;
          all = all.concat(res.v.map(tagResult));
          show();
        }));
        if (plan && plan.nomTag) {
          jobs.push(ok(cached('nca|' + plan.nomTag + ark, () => nominatim(plan.nomTag, g.ll, { boxDeg: plan.nomBoxDeg, expandBoxDeg: plan.expandBoxDeg, boundedOnly: true, isParking: plan.isParking }))).then(res => {
            if (id !== searchState.runId) return;
            errs += res.err || 0;
            all = all.concat(res.v.map(tagResult));
            show();
          }));
        }
        total += jobs.length;
        await Promise.all(jobs);
      } else {
        // Fallback: direct text search if anchor place could not be geocoded
        const ph = await ok(cached('p|' + norm(q) + rk, () => photon(q, ref)));
        if (id !== searchState.runId) return;
        errs += ph.err || 0;
        all = all.concat(ph.v);
      }
      pend--; show(); return;
    }

    // 2) Pure category OR regular text query
    if (!(cats.length || toks.join('').length >= 3) || (covered && local.length >= 12 && !pureCat)) { pend--; show(); return; }
    total++;
    const r = await ok(cached('o|' + toks + cats.join() + rk, () => overpass(toks, cats, ref, null, part => {
      if (id !== searchState.runId) return;
      all = all.concat(part);
      show();
    })));
    if (id !== searchState.runId) return;
    errs += r.err || 0;
    all = all.concat(r.v);
    show();
    if (pureCat && !nomDone && plan && plan.nomTag && all.length < 6) {
      nomDone = true;
      total++;
      const nom = await ok(cached('nc|' + plan.nomTag + rk, () => nominatim(plan.nomTag, ref, { boxDeg: plan.nomBoxDeg, expandBoxDeg: plan.expandBoxDeg, boundedOnly: true, isParking: plan.isParking })));
      if (id !== searchState.runId) return;
      errs += nom.err || 0;
      all = all.concat(nom.v);
      show();
    }
    if (pureCat && !all.length) {
      total++;
      const ph = await ok(cached('p|' + norm(q) + rk, () => photon(q, ref)));
      if (id !== searchState.runId) return;
      errs += ph.err || 0;
      all = all.concat(ph.v);
    }
    pend--; show();
  };
  if (enter) startOp(); else setTimeout(startOp, isCombo ? 450 : 600);
  show();
}

let searchInputListenersBound = false;
export function initSearchInputListeners() {
  if (searchInputListenersBound) return;
  searchInputListenersBound = true;
  const qEl = $('q');
  if (!qEl) return;
  qEl.addEventListener('input', () => {
    syncSearchClearBtn();
    const val = qEl.value.trim();
    if (gActiveQuickCat && norm(val) !== norm(gActiveQuickCat) && norm(val) !== norm(quickDisplayTerm(gActiveQuickCat))) {
      gActiveQuickCat = '';
      gSearchRenderFocus();
    }
    clearTimeout(searchState.tPh);
    searchState.tPh = setTimeout(() => runSearch(qEl.value, false), 250);
  });
  qEl.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      clearTimeout(searchState.tPh);
      runSearch(qEl.value, true);
      qEl.blur();
    }
  });
}
