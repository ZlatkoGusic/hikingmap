// ViaPeak — Network Routing API (Valhalla, OSRM, Progressive BRouter, Staggered Hedge Race & Real AbortSignal)
import {
  makeRouteErr,
  classifyHttpStatus,
  attachParentAbort,
  sleepAbortable,
  createFetchWithTimeout,
  runHedgedProviders,
  runCarAltsSupplement,
  parseValhallaResponse,
  parseOsrmResponse,
  parseBrouterFeature
} from './route-providers.js';

const BROUTER_GRACE_MS = 500;
const BROUTER_ALT_TIMEOUT_MS = 4500;

export async function routeSegAlts(a, b, pf, wantAlts = true, headingDeg = null, opts = null) {
  const directFallback = (reason) => {
    const seg = HikeMath.buildDirectSegment(a, b, pf);
    if (reason) seg.fallbackReason = reason;
    const out = [seg];
    if (reason) out.fallbackReason = reason;
    return out;
  };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return directFallback('offline');
  const extSignal = opts && opts.signal ? opts.signal : null;
  if (extSignal && extSignal.aborted) return directFallback('aborted');

  const useWantAlts = opts && typeof opts.wantAlts === 'boolean' ? opts.wantAlts : Boolean(wantAlts);
  const rawSnap = opts && (opts.snapRadiusM != null ? Number(opts.snapRadiusM) : Number(opts.maxSnapRadiusM));
  const snapM = Number.isFinite(rawSnap) && rawSnap > 0 ? Math.min(1000, Math.max(50, Math.round(rawSnap))) : 0;
  const onAltsUpdate = opts && typeof opts.onAltsUpdate === 'function' ? opts.onAltsUpdate : null;
  const fetchWithTimeout = createFetchWithTimeout(extSignal);

  const valhalla = async (targetPf, sig, timeoutMs = 9000) => {
    const startedAt = Date.now();
    const queryValhalla = async (relaxedFilter, msBudget) => {
      const body = HikeMath.buildValhallaRequest(a, b, targetPf, { wantAlts: useWantAlts, headingDeg, relaxedFilter, maxSnapRadiusM: snapM });
      return fetchWithTimeout('https://valhalla1.openstreetmap.de/route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }, msBudget, sig);
    };
    let r = await queryValhalla(false, timeoutMs);
    if (!r.ok && targetPf === 'car' && r.status < 500 && r.status !== 429) {
      const remMs = timeoutMs - (Date.now() - startedAt);
      if (remMs >= 800 && !(sig && sig.aborted) && !(extSignal && extSignal.aborted)) {
        r = await queryValhalla(true, remMs);
      }
    }
    if (!r.ok) throw makeRouteErr(classifyHttpStatus(r.status), r.status);
    const j = await r.json();
    const parsed = parseValhallaResponse(j, targetPf);
    if (!parsed.length) throw makeRouteErr('no_route', 200);
    const ranked = HikeMath.rankRouteAlternatives(parsed, targetPf);
    if (!ranked.length) throw makeRouteErr('no_route', 200);
    return ranked;
  };

  const brouterProfile = async (bProf, targetPf, idx, sig, timeoutMs = 8500) => {
    const r = await fetchWithTimeout(
      'https://brouter.de/brouter?lonlats=' + a.lng + ',' + a.lat + '|' + b.lng + ',' + b.lat + '&profile=' + bProf + '&alternativeidx=' + idx + '&format=geojson&turnInstructionMode=3',
      null, timeoutMs, sig
    );
    if (!r.ok) throw makeRouteErr(classifyHttpStatus(r.status), r.status);
    const j = await r.json();
    return parseBrouterFeature(j, targetPf);
  };

  const brouterProgressive = async (bProf, targetPf, raceSig, timeoutMs = 8500) => {
    if (!useWantAlts) {
      const primary = await brouterProfile(bProf, targetPf, 0, raceSig, timeoutMs);
      const ranked = HikeMath.rankRouteAlternatives([primary], targetPf);
      if (ranked.length) return ranked;
      throw makeRouteErr('no_route', 200);
    }
    const brouterStartedAt = Date.now();
    // Bind idx=1 and idx=2 ONLY to external user signal (+ soft timeout), NEVER to race winner cleanup
    const altCtrl = new AbortController();
    const detachAltExt = attachParentAbort(altCtrl, extSignal);
    let primaryWon = false;
    const onRaceAbort = () => { if (!primaryWon) { try { altCtrl.abort(); } catch (e) {} } };
    if (raceSig) raceSig.addEventListener('abort', onRaceAbort, { once: true });

    const altBudgetMs = Math.max(1500, Number(opts && opts.brouterAltTimeoutMs) || BROUTER_ALT_TIMEOUT_MS);
    const settledAlts = [];
    const altTasks = [1, 2].map((idx) => {
      const state = { done: false, val: null };
      const p = brouterProfile(bProf, targetPf, idx, altCtrl.signal, altBudgetMs)
        .then((val) => { state.done = true; if (val && val.pts && val.pts.length > 1) { state.val = val; settledAlts.push(val); } return val; })
        .catch(() => { state.done = true; return null; });
      return { state, p };
    });

    let primary;
    try {
      primary = await brouterProfile(bProf, targetPf, 0, raceSig, timeoutMs);
    } catch (err) {
      if (raceSig) raceSig.removeEventListener('abort', onRaceAbort);
      try { altCtrl.abort(); } catch (e) {}
      detachAltExt();
      throw err;
    }

    if ((raceSig && raceSig.aborted) || (extSignal && extSignal.aborted)) {
      if (raceSig) raceSig.removeEventListener('abort', onRaceAbort);
      try { altCtrl.abort(); } catch (e) {}
      detachAltExt();
      throw makeRouteErr('aborted', 0);
    }

    const elapsedMs = Date.now() - brouterStartedAt;
    const hedgeMs = opts && opts.hedged ? (Number(opts.hedgeDelayMs) || 1200) : BROUTER_GRACE_MS + 100;
    const beforeHedgeMs = elapsedMs < hedgeMs ? Math.max(120, hedgeMs - elapsedMs - 80) : 150;
    const graceMs = Math.min(BROUTER_GRACE_MS, beforeHedgeMs);
    const allAltsDone = Promise.all(altTasks.map((t) => t.p));
    if (altTasks.some((t) => !t.state.done)) {
      await Promise.race([allAltsDone, sleepAbortable(graceMs, raceSig || extSignal)]);
    }

    if ((raceSig && raceSig.aborted) || (extSignal && extSignal.aborted)) {
      if (raceSig) raceSig.removeEventListener('abort', onRaceAbort);
      try { altCtrl.abort(); } catch (e) {}
      detachAltExt();
      throw makeRouteErr('aborted', 0);
    }

    primaryWon = true;
    if (raceSig) raceSig.removeEventListener('abort', onRaceAbort);

    const collected = [primary, ...settledAlts];
    const initialRanked = HikeMath.rankRouteAlternatives(collected, targetPf);
    const pendingTasks = altTasks.filter((t) => !t.state.done);

    if (pendingTasks.length && onAltsUpdate) {
      let emittedCount = initialRanked.length;
      pendingTasks.forEach((t) => {
        t.p.then((val) => {
          if (!val || !val.pts || val.pts.length < 2 || (extSignal && extSignal.aborted)) return;
          if (!collected.includes(val)) collected.push(val);
          const merged = HikeMath.rankRouteAlternatives(collected, targetPf);
          if (merged.length > emittedCount) {
            emittedCount = merged.length;
            try { onAltsUpdate(merged); } catch (e) {}
          }
        });
      });
      allAltsDone.finally(() => detachAltExt());
    } else {
      if (pendingTasks.length) { try { altCtrl.abort(); } catch (e) {} }
      detachAltExt();
    }

    if (initialRanked.length) return initialRanked;
    throw makeRouteErr('no_route', 200);
  };

  const osm = (k, targetPf, sig, timeoutMs = 8500) => async () => {
    const radParam = snapM > 0 ? '&radiuses=' + snapM + ';' + snapM : '';
    const altParam = useWantAlts ? (targetPf === 'car' ? '3' : 'true') : 'false';
    const r = await fetchWithTimeout(
      'https://routing.openstreetmap.de/routed-' + k + '/route/v1/driving/' + a.lng + ',' + a.lat + ';' + b.lng + ',' + b.lat + '?overview=full&geometries=geojson&steps=true&alternatives=' + altParam + radParam,
      null, timeoutMs, sig
    );
    if (!r.ok) throw makeRouteErr(classifyHttpStatus(r.status), r.status);
    const j = await r.json();
    const parsed = parseOsrmResponse(j, targetPf, useWantAlts);
    const ranked = HikeMath.rankRouteAlternatives(parsed, targetPf);
    if (!ranked.length) throw makeRouteErr('no_route', 200);
    return ranked;
  };

  const maybeSupplementCar = (res) => {
    if (pf !== 'car' || !useWantAlts || !onAltsUpdate || !Array.isArray(res) || !res.length || res.length >= 3 || res[0].direct || res[0].mode === 'direct') return res;
    const winEng = res[0].engine || '';
    const supBudget = Math.max(1200, Math.min(4500, Number(opts && opts.carSupplementTimeoutMs) || 4000));
    const reqMs = Math.max(800, supBudget - 150);
    const tasks = [];
    if (winEng !== 'osrm') tasks.push((sig) => osm('car', 'car', sig, reqMs)());
    if (winEng !== 'brouter') {
      tasks.push((sig) => brouterProfile('car-fast', 'car', 0, sig, reqMs));
      tasks.push((sig) => brouterProfile('car-fast', 'car', 1, sig, reqMs));
      tasks.push((sig) => brouterProfile('car-fast', 'car', 2, sig, reqMs));
    }
    if (winEng !== 'valhalla') tasks.push((sig) => valhalla('car', sig, reqMs));
    runCarAltsSupplement(res, tasks, { extSignal, onAltsUpdate, timeoutMs: supBudget });
    return res;
  };

  const hardMs = Math.min(6500, Math.max(1000, Number(opts && opts.hardTimeoutMs) || 6500));
  const delayMs = Math.max(250, Number(opts && opts.hedgeDelayMs) || 1500);

  if (pf === 'trail') {
    if (opts && opts.hedged) {
      const providers = opts.preferBrouter
        ? [(sig) => brouterProgressive('hiking-mountain', 'trail', sig, hardMs), (sig) => valhalla('trail', sig, hardMs), (sig) => osm('foot', 'foot', sig, hardMs)()]
        : [(sig) => valhalla('trail', sig, hardMs), (sig) => osm('foot', 'foot', sig, hardMs)(), (sig) => brouterProgressive('hiking-mountain', 'trail', sig, hardMs)];
      return runHedgedProviders(providers, { hedgeDelayMs: delayMs, hardTimeoutMs: hardMs, extSignal, onAllFailed: directFallback });
    }
    try { return await brouterProgressive('hiking-mountain', 'trail', extSignal); } catch (e) { if (extSignal && extSignal.aborted) return directFallback('aborted'); }
    try { return await valhalla('trail', extSignal); } catch (e) { if (extSignal && extSignal.aborted) return directFallback('aborted'); }
    try { return await osm('foot', 'foot', extSignal)(); } catch (e) { return directFallback(extSignal && extSignal.aborted ? 'aborted' : 'no_route'); }
  }

  if (pf === 'car') {
    if (opts && opts.hedged) {
      const res = await runHedgedProviders([
        (sig) => valhalla('car', sig, hardMs),
        (sig) => osm('car', 'car', sig, hardMs)(),
        (sig) => brouterProgressive('car-fast', 'car', sig, hardMs)
      ], { hedgeDelayMs: delayMs, hardTimeoutMs: hardMs, extSignal, onAllFailed: directFallback });
      return maybeSupplementCar(res);
    }
    try { return maybeSupplementCar(await valhalla('car', extSignal)); } catch (e) { if (extSignal && extSignal.aborted) return directFallback('aborted'); }
    try { return maybeSupplementCar(await osm('car', 'car', extSignal)()); } catch (e) { if (extSignal && extSignal.aborted) return directFallback('aborted'); }
    try { return maybeSupplementCar(await brouterProgressive('car-fast', 'car', extSignal)); } catch (e) { if (extSignal && extSignal.aborted) return directFallback('aborted'); }
    return directFallback('no_route');
  }

  if (opts && opts.hedged) {
    return runHedgedProviders([
      (sig) => valhalla('foot', sig, hardMs),
      (sig) => osm('foot', 'foot', sig, hardMs)()
    ], { hedgeDelayMs: delayMs, hardTimeoutMs: hardMs, extSignal, onAllFailed: directFallback });
  }
  try { return await valhalla('foot', extSignal); } catch (e) { if (extSignal && extSignal.aborted) return directFallback('aborted'); }
  try { return await osm('foot', 'foot', extSignal)(); } catch (e) { return directFallback(extSignal && extSignal.aborted ? 'aborted' : 'no_route'); }
}
