// ViaPeak — Network Routing API (Valhalla, OSRM, Progressive BRouter, Multi-Profile Supplement & Real AbortSignal)
import {
  makeRouteErr,
  classifyHttpStatus,
  attachParentAbort,
  sleepAbortable,
  createFetchWithTimeout,
  runHedgedProviders,
  runAltsSupplement,
  parseValhallaResponse,
  parseOsrmResponse,
  parseBrouterFeature
} from './route-providers.js';

const BROUTER_GRACE_MS = 500;
const BROUTER_ALT_TIMEOUT_MS = 4500;
const rankAlts = (list, targetPf) => (typeof HikeMath.rankAndDedupeRouteAlts === 'function' ? HikeMath.rankAndDedupeRouteAlts(list, targetPf) : HikeMath.rankRouteAlternatives(list, targetPf));

function createProviderKit(a, b, pf, useWantAlts, headingDeg, snapM, extSignal, opts) {
  const fetchWithTimeout = createFetchWithTimeout(extSignal);
  const airDistM = typeof HikeMath !== 'undefined' && typeof HikeMath.haversineApproxM === 'function'
    ? HikeMath.haversineApproxM(a.lat, a.lng, b.lat, b.lng) : 0;
  const defaultBudget = airDistM > 25000 ? 6500 : 4500;
  const supBudget = Math.max(1200, Math.min(6500, Number(opts && (opts.supplementTimeoutMs || opts.carSupplementTimeoutMs)) || defaultBudget));

  const valhalla = async (targetPf, sig, timeoutMs = 9000) => {
    const startedAt = Date.now();
    const queryValhalla = async (relaxedFilter, msBudget) => {
      const body = HikeMath.buildValhallaRequest(a, b, targetPf, { wantAlts: useWantAlts, headingDeg, relaxedFilter, maxSnapRadiusM: snapM });
      return fetchWithTimeout('https://valhalla1.openstreetmap.de/route', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      }, msBudget, sig);
    };
    let usedRelaxed = false;
    let r = await queryValhalla(false, timeoutMs);
    if (!r.ok && targetPf === 'car' && r.status < 500 && r.status !== 429) {
      const remMs = timeoutMs - (Date.now() - startedAt);
      if (remMs >= 800 && !(sig && sig.aborted) && !(extSignal && extSignal.aborted)) {
        r = await queryValhalla(true, remMs);
        if (r.ok) usedRelaxed = true;
      }
    }
    if (!r.ok) throw makeRouteErr(classifyHttpStatus(r.status), r.status);
    const parsed = parseValhallaResponse(await r.json(), targetPf);
    if (!parsed.length) throw makeRouteErr('no_route', 200);
    if (usedRelaxed) parsed.forEach((p) => { p.unpavedHint = true; });
    const ranked = rankAlts(parsed, targetPf);
    if (!ranked.length) throw makeRouteErr('no_route', 200);
    return ranked;
  };

  const brouterProfile = async (bProf, targetPf, idx, sig, timeoutMs = 8500) => {
    const r = await fetchWithTimeout(
      'https://brouter.de/brouter?lonlats=' + a.lng + ',' + a.lat + '|' + b.lng + ',' + b.lat + '&profile=' + bProf + '&alternativeidx=' + idx + '&format=geojson&turnInstructionMode=3',
      null, timeoutMs, sig
    );
    if (!r.ok) throw makeRouteErr(classifyHttpStatus(r.status), r.status);
    return parseBrouterFeature(await r.json(), targetPf);
  };

  const osm = (k, targetPf, sig, timeoutMs = 8500) => async () => {
    const radParam = snapM > 0 ? '&radiuses=' + snapM + ';' + snapM : '';
    const altParam = useWantAlts ? '3' : 'false';
    const baseUrl = 'https://routing.openstreetmap.de/routed-' + k + '/route/v1/driving/' + a.lng + ',' + a.lat + ';' + b.lng + ',' + b.lat + '?overview=full&geometries=geojson&steps=true&alternatives=' + altParam + radParam;
    const hasBrg = k === 'car' && headingDeg != null && Number.isFinite(Number(headingDeg));
    const brgParam = hasBrg ? ('&bearings=' + (((Math.round(Number(headingDeg)) % 360) + 360) % 360) + ',60;') : '';
    let r = await fetchWithTimeout(baseUrl + brgParam, null, timeoutMs, sig);
    if (!r.ok && hasBrg && r.status === 400 && !(sig && sig.aborted) && !(extSignal && extSignal.aborted)) {
      r = await fetchWithTimeout(baseUrl, null, timeoutMs, sig);
    }
    if (!r.ok) throw makeRouteErr(classifyHttpStatus(r.status), r.status);
    const parsed = parseOsrmResponse(await r.json(), targetPf, useWantAlts);
    const ranked = rankAlts(parsed, targetPf);
    if (!ranked.length) throw makeRouteErr('no_route', 200);
    return ranked;
  };

  const buildSupplementPlan = (winEng, reqMs) => {
    const tasks = [], phase2Tasks = [];
    if (pf === 'trail') {
      if (winEng !== 'brouter') [0, 1, 2].forEach((idx) => tasks.push((sig) => brouterProfile('hiking-mountain', 'trail', idx, sig, reqMs)));
      if (winEng !== 'valhalla') tasks.push((sig) => valhalla('trail', sig, reqMs));
      if (winEng !== 'osrm') tasks.push((sig) => osm('foot', 'trail', sig, reqMs)());
    } else if (pf === 'foot') {
      if (winEng !== 'brouter') [0, 1, 2].forEach((idx) => tasks.push((sig) => brouterProfile('trekking', 'foot', idx, sig, reqMs)));
      if (winEng !== 'osrm') tasks.push((sig) => osm('foot', 'foot', sig, reqMs)());
      if (winEng !== 'valhalla') tasks.push((sig) => valhalla('foot', sig, reqMs));
      [0, 1, 2].forEach((idx) => phase2Tasks.push((sig, remMs) => brouterProfile('shortest', 'foot', idx, sig, remMs)));
    } else {
      if (winEng !== 'osrm') tasks.push((sig) => osm('car', 'car', sig, reqMs)());
      if (winEng !== 'brouter') [0, 1, 2].forEach((idx) => tasks.push((sig) => brouterProfile('car-fast', 'car', idx, sig, reqMs)));
      if (winEng !== 'valhalla') tasks.push((sig) => valhalla('car', sig, reqMs));
    }
    return { tasks, phase2Tasks };
  };

  return { supBudget, valhalla, brouterProfile, osm, buildSupplementPlan };
}

export function supplementRouteAlts(a, b, pf, baseAlts, opts = null) {
  if (!Array.isArray(baseAlts) || !baseAlts.length || baseAlts.length >= 3) return false;
  if (baseAlts[0].direct || baseAlts[0].mode === 'direct') return false;
  const extSignal = opts && opts.signal ? opts.signal : null;
  const onAltsUpdate = opts && typeof opts.onAltsUpdate === 'function' ? opts.onAltsUpdate : null;
  if (!onAltsUpdate || (extSignal && extSignal.aborted) || (typeof navigator !== 'undefined' && navigator.onLine === false)) return false;
  const kit = createProviderKit(a, b, pf, true, null, 0, extSignal, opts);
  const reqMs = Math.max(800, kit.supBudget - 150);
  const plan = kit.buildSupplementPlan(baseAlts[0].engine || '', reqMs);
  return runAltsSupplement(baseAlts, plan.tasks, pf, {
    extSignal, onAltsUpdate, timeoutMs: kit.supBudget, maxTimeoutMs: 6500, phase2Tasks: plan.phase2Tasks
  });
}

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
  const kit = createProviderKit(a, b, pf, useWantAlts, headingDeg, snapM, extSignal, opts);
  const { supBudget, valhalla, brouterProfile, osm, buildSupplementPlan } = kit;

  const brouterProgressive = async (bProf, targetPf, raceSig, timeoutMs = 8500) => {
    if (!useWantAlts) {
      const primary = await brouterProfile(bProf, targetPf, 0, raceSig, timeoutMs);
      const ranked = rankAlts([primary], targetPf);
      if (ranked.length) return ranked;
      throw makeRouteErr('no_route', 200);
    }
    const brouterStartedAt = Date.now();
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
    const initialRanked = rankAlts(collected, targetPf);
    const pendingTasks = altTasks.filter((t) => !t.state.done);

    if (pendingTasks.length && onAltsUpdate && initialRanked.length < 3) {
      initialRanked.supplementActive = true;
      let emittedCount = initialRanked.length;
      let latestMerged = initialRanked;
      let doneSent = false;
      pendingTasks.forEach((t) => {
        t.p.then((val) => {
          if (!val || !val.pts || val.pts.length < 2 || (extSignal && extSignal.aborted)) return;
          if (!collected.includes(val)) collected.push(val);
          const merged = rankAlts(collected, targetPf);
          const changed = merged.length !== latestMerged.length || merged.some((r, idx) => r !== latestMerged[idx]);
          if (changed) {
            emittedCount = merged.length;
            latestMerged = merged;
            const isDone = emittedCount >= 3;
            if (isDone) doneSent = true;
            try { onAltsUpdate(merged, { done: isDone }); } catch (e) {}
          }
        });
      });
      allAltsDone.finally(() => {
        detachAltExt();
        if (doneSent || (extSignal && extSignal.aborted)) return;
        if (emittedCount >= 3) { doneSent = true; try { onAltsUpdate(latestMerged, { done: true }); } catch (e) {} return; }
        const reqMs = Math.max(800, supBudget - 150);
        const plan = buildSupplementPlan('brouter', reqMs);
        const started = runAltsSupplement(latestMerged, plan.tasks, targetPf, {
          extSignal, onAltsUpdate, timeoutMs: supBudget, maxTimeoutMs: 6500, phase2Tasks: plan.phase2Tasks
        });
        if (!started) { doneSent = true; try { onAltsUpdate(latestMerged, { done: true }); } catch (e) {} }
      });
    } else {
      if (pendingTasks.length) { try { altCtrl.abort(); } catch (e) {} }
      detachAltExt();
    }

    if (initialRanked.length) return initialRanked;
    throw makeRouteErr('no_route', 200);
  };

  const maybeSupplementAlts = (res) => {
    if (!useWantAlts || !onAltsUpdate || !Array.isArray(res) || !res.length || res.length >= 3 || res.supplementActive || res[0].direct || res[0].mode === 'direct') return res;
    const reqMs = Math.max(800, supBudget - 150);
    const plan = buildSupplementPlan(res[0].engine || '', reqMs);
    if (runAltsSupplement(res, plan.tasks, pf, {
      extSignal, onAltsUpdate, timeoutMs: supBudget, maxTimeoutMs: 6500, phase2Tasks: plan.phase2Tasks
    })) res.supplementActive = true;
    return res;
  };

  const defaultHard = pf === 'car' ? 8500 : 6500;
  const hardMs = Math.min(8500, Math.max(1000, Number(opts && opts.hardTimeoutMs) || defaultHard));
  const delayMs = Math.max(250, Number(opts && opts.hedgeDelayMs) || 1500);

  if (pf === 'trail') {
    if (opts && opts.hedged) {
      const providers = opts.preferBrouter
        ? [(sig) => brouterProgressive('hiking-mountain', 'trail', sig, hardMs), (sig) => valhalla('trail', sig, hardMs), (sig) => osm('foot', 'trail', sig, hardMs)()]
        : [(sig) => valhalla('trail', sig, hardMs), (sig) => osm('foot', 'trail', sig, hardMs)(), (sig) => brouterProgressive('hiking-mountain', 'trail', sig, hardMs)];
      return maybeSupplementAlts(await runHedgedProviders(providers, { hedgeDelayMs: delayMs, hardTimeoutMs: hardMs, extSignal, onAllFailed: directFallback }));
    }
    try { return maybeSupplementAlts(await brouterProgressive('hiking-mountain', 'trail', extSignal)); } catch (e) { if (extSignal && extSignal.aborted) return directFallback('aborted'); }
    try { return maybeSupplementAlts(await valhalla('trail', extSignal)); } catch (e) { if (extSignal && extSignal.aborted) return directFallback('aborted'); }
    try { return maybeSupplementAlts(await osm('foot', 'trail', extSignal)()); } catch (e) { return directFallback(extSignal && extSignal.aborted ? 'aborted' : 'no_route'); }
  }

  if (pf === 'car') {
    if (opts && opts.hedged) {
      const carDelayMs = Math.max(delayMs, 3800);
      return maybeSupplementAlts(await runHedgedProviders([
        (sig) => valhalla('car', sig, hardMs),
        (sig) => osm('car', 'car', sig, hardMs)(),
        (sig) => brouterProgressive('car-fast', 'car', sig, hardMs)
      ], { hedgeDelayMs: carDelayMs, hardTimeoutMs: hardMs, extSignal, onAllFailed: directFallback }));
    }
    try { return maybeSupplementAlts(await valhalla('car', extSignal)); } catch (e) { if (extSignal && extSignal.aborted) return directFallback('aborted'); }
    try { return maybeSupplementAlts(await osm('car', 'car', extSignal)()); } catch (e) { if (extSignal && extSignal.aborted) return directFallback('aborted'); }
    try { return maybeSupplementAlts(await brouterProgressive('car-fast', 'car', extSignal)); } catch (e) { if (extSignal && extSignal.aborted) return directFallback('aborted'); }
    return directFallback('no_route');
  }

  if (opts && opts.hedged) {
    return maybeSupplementAlts(await runHedgedProviders([
      (sig) => valhalla('foot', sig, hardMs),
      (sig) => osm('foot', 'foot', sig, hardMs)(),
      (sig) => brouterProgressive('trekking', 'foot', sig, hardMs)
    ], { hedgeDelayMs: delayMs, hardTimeoutMs: hardMs, extSignal, onAllFailed: directFallback }));
  }
  try { return maybeSupplementAlts(await valhalla('foot', extSignal)); } catch (e) { if (extSignal && extSignal.aborted) return directFallback('aborted'); }
  try { return maybeSupplementAlts(await osm('foot', 'foot', extSignal)()); } catch (e) { if (extSignal && extSignal.aborted) return directFallback('aborted'); }
  try { return maybeSupplementAlts(await brouterProgressive('trekking', 'foot', extSignal)); } catch (e) { return directFallback(extSignal && extSignal.aborted ? 'aborted' : 'no_route'); }
}
