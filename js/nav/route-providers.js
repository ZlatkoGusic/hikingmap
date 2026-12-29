// ViaPeak — Network Routing Transport & Response Parsers (Level 0, zero internal imports)

export function makeRouteErr(kind, status = 0) {
  const err = new Error(kind); err.routeErrKind = kind; err.status = status; return err;
}

export function classifyHttpStatus(status) {
  return (status === 429 || status >= 500 || status === 408 || status === 0) ? 'busy' : 'no_route';
}

export function attachParentAbort(ctrl, parentSignal) {
  if (!parentSignal) return () => {};
  if (parentSignal.aborted) { ctrl.abort(); return () => {}; }
  const onAbort = () => ctrl.abort();
  parentSignal.addEventListener('abort', onAbort, { once: true });
  return () => parentSignal.removeEventListener('abort', onAbort);
}

export function sleepAbortable(ms, signal) {
  return new Promise((resolve) => {
    if (signal && signal.aborted) { resolve(); return; }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true; clearTimeout(tm);
      if (signal) signal.removeEventListener('abort', finish);
      resolve();
    };
    const tm = setTimeout(finish, Math.max(0, ms));
    if (signal) signal.addEventListener('abort', finish, { once: true });
  });
}

export function createFetchWithTimeout(extSignal) {
  return (url, init, ms, parentSignal) => {
    const c = new AbortController();
    const detachParent = attachParentAbort(c, parentSignal);
    const detachExt = parentSignal !== extSignal ? attachParentAbort(c, extSignal) : () => {};
    if (c.signal.aborted) { detachParent(); detachExt(); return Promise.reject(makeRouteErr('aborted', 0)); }
    let timedOut = false;
    const tm = setTimeout(() => { timedOut = true; c.abort(); }, Math.max(250, ms || 8500));
    return fetch(url, Object.assign({}, init || {}, { signal: c.signal }))
      .catch(() => {
        if ((parentSignal && parentSignal.aborted) || (extSignal && extSignal.aborted)) throw makeRouteErr('aborted', 0);
        throw makeRouteErr('busy', timedOut ? 408 : 0);
      })
      .finally(() => { clearTimeout(tm); detachParent(); detachExt(); });
  };
}

export function runHedgedProviders(providers, opts) {
  const hedgeDelayMs = Math.max(250, Number(opts.hedgeDelayMs) || 1500);
  const hardTimeoutMs = Math.max(1000, Number(opts.hardTimeoutMs) || 6500);
  const extSignal = opts.extSignal || null, onAllFailed = opts.onAllFailed;
  return new Promise((resolve) => {
    if (extSignal && extSignal.aborted) { resolve(onAllFailed('aborted')); return; }
    let settled = false, launched = 0, failed = 0, sawBusy = false;
    const started = new Array(providers.length).fill(false), ctrls = new Array(providers.length).fill(null), timers = [];
    const finish = (val, winnerIdx = -1) => {
      if (settled) return;
      settled = true;
      while (timers.length) clearTimeout(timers.pop());
      if (extSignal) extSignal.removeEventListener('abort', onExtAbort);
      for (let i = 0; i < ctrls.length; i++) if (i !== winnerIdx && ctrls[i]) { try { ctrls[i].abort(); } catch (e) {} }
      resolve(val);
    };
    const onExtAbort = () => finish(onAllFailed('aborted'));
    if (extSignal) extSignal.addEventListener('abort', onExtAbort, { once: true });
    const launch = (idx) => {
      if (settled || idx >= providers.length || started[idx]) return;
      started[idx] = true; launched++;
      const ctrl = new AbortController(); ctrls[idx] = ctrl;
      Promise.resolve().then(() => providers[idx](ctrl.signal)).then((res) => {
        if (settled) return;
        if (Array.isArray(res) && res.length && res[0] && Array.isArray(res[0].pts) && res[0].pts.length >= 2) { finish(res, idx); return; }
        throw makeRouteErr('no_route', 200);
      }).catch((err) => {
        if (settled) return;
        const kind = err && err.routeErrKind ? err.routeErrKind : (ctrl.signal.aborted ? 'aborted' : 'busy');
        if (kind === 'busy') sawBusy = true;
        failed++;
        const nextIdx = started.findIndex((s) => !s);
        if (nextIdx >= 0) launch(nextIdx);
        else if (failed >= launched) finish(onAllFailed(sawBusy ? 'busy' : 'no_route'));
      });
    };
    timers.push(setTimeout(() => { if (!settled) finish(onAllFailed('busy')); }, hardTimeoutMs));
    for (let i = 1; i < providers.length; i++) timers.push(setTimeout(() => launch(i), hedgeDelayMs * i));
    launch(0);
  });
}

const UNPAVED_CLS_RE = /^(?:unpaved|gravel|dirt|track)$/i;

function sumOsrmUnpavedM(steps) {
  let sum = 0;
  for (let i = 0; i < steps.length; i++) {
    const st = steps[i], inters = st && Array.isArray(st.intersections) ? st.intersections : null;
    if (!inters) continue;
    const hasUnpaved = inters.some((ix) => ix && Array.isArray(ix.classes) && ix.classes.some((c) => UNPAVED_CLS_RE.test(String(c || '').trim())));
    if (hasUnpaved) sum += Math.max(0, Number(st.distance) || 0);
  }
  return Math.round(sum);
}

function countOsrmUnnamedTurns(steps) {
  return steps.filter((st) => {
    const m = st && st.maneuver, mt = m ? String(m.type || '').toLowerCase() : '', md = m ? String(m.modifier || '').toLowerCase() : '';
    return (mt === 'turn' || mt === 'end of road') && md && md !== 'straight' && !(st.name && st.name.trim()) && !(st.ref && st.ref.trim());
  }).length;
}

const GLOBAL_MAJOR_FALLBACK_RE = /\b(?:(?:I|US|SR|SH|HWY|TC)[\s-]?\d+[a-z]?|(?:A|M|E)[\s-]?\d+(?:\.\d+)?[a-z]?|(?:B|D|N|S)-?\d+[a-z]?|Interstate\s+\d+|Autobahn\s+\d+|Autocesta\s+\w+|Motorway\s+\w+)\b/i;

function hasOsrmHighway(steps) {
  const re = (typeof HikeMath !== 'undefined' && HikeMath.MAJOR_ROAD_RE) || GLOBAL_MAJOR_FALLBACK_RE;
  return steps.some((st) => re.test(((st && st.ref) || '') + ' ' + ((st && st.name) || '')));
}

export function parseValhallaResponse(j, targetPf) {
  if (j && Array.isArray(j.routes) && j.routes.length) {
    return j.routes.filter((rt) => rt && rt.geometry && Array.isArray(rt.legs) && rt.legs.length).map((rt) => {
      const pts = HikeMath.decodePolyline6(rt.geometry), d = Math.round(Number(rt.distance) || 0) || stats(pts).d;
      const durSec = Number.isFinite(Number(rt.duration)) ? Number(rt.duration) : null;
      const ms = HikeMath.calcRouteEtaMs({ distanceM: d, profile: targetPf, routerDurationSec: targetPf === 'car' ? durSec : null });
      const turns = HikeMath.parseOsrmTurns(rt.legs, pts), steps = rt.legs.flatMap((lg) => (lg && Array.isArray(lg.steps) ? lg.steps : []));
      const roadNames = steps.flatMap((st) => [st && st.ref, st && st.name].filter((v) => typeof v === 'string' && v.trim()));
      const unnamedTurns = countOsrmUnnamedTurns(steps);
      const via = targetPf === 'car' ? HikeMath.extractRouteCorridorLabel(roadNames) : '';
      const hasHighway = hasOsrmHighway(steps);
      const unpavedM = targetPf === 'car' ? sumOsrmUnpavedM(steps) : 0;
      return { pts, d, up: 0, dn: 0, durSec: targetPf === 'car' ? durSec : null, ms, prof: targetPf, turns, unnamedTurns, via, hasHighway, unpavedM, unpavedHint: false, engine: 'valhalla' };
    });
  }
  const trips = [j && j.trip, ...((j && j.alternates) || []).map((x) => x && x.trip)].filter((t) => t && t.legs && t.legs[0] && t.legs[0].shape);
  return trips.map((t) => {
    const leg = t.legs[0], pts = HikeMath.decodePolyline6(leg.shape);
    const d = Math.round(((t.summary && Number(t.summary.length)) || 0) * 1000) || stats(pts).d;
    const durSec = t.summary && Number.isFinite(Number(t.summary.time)) ? Number(t.summary.time) : null;
    const ms = HikeMath.calcRouteEtaMs({ distanceM: d, profile: targetPf, routerDurationSec: targetPf === 'car' ? durSec : null });
    const turns = HikeMath.parseValhallaTurns(t.legs, pts), man = Array.isArray(leg.maneuvers) ? leg.maneuvers : [];
    const roadNames = man.flatMap((m) => (m && Array.isArray(m.street_names) ? m.street_names : []));
    const unnamedTurns = man.filter((m) => m && [9, 10, 11, 14, 15, 16].includes(Number(m.type)) && (!Array.isArray(m.street_names) || !m.street_names.length)).length;
    const via = targetPf === 'car' ? HikeMath.extractRouteCorridorLabel(roadNames) : '';
    const unpavedM = targetPf === 'car' ? Math.round(man.reduce((acc, m) => acc + (m && (m.rough || m.unpaved) ? Math.max(0, Number(m.length) || 0) * 1000 : 0), 0)) : 0;
    const unpavedHint = targetPf === 'car' && Boolean(t.summary && t.summary.has_unpaved);
    return { pts, d, up: 0, dn: 0, durSec: targetPf === 'car' ? durSec : null, ms, prof: targetPf, turns, unnamedTurns, via, hasHighway: !!(t.summary && t.summary.has_highway), unpavedM, unpavedHint, engine: 'valhalla' };
  });
}

export function parseOsrmResponse(j, targetPf, useWantAlts) {
  if (j && j.code && j.code !== 'Ok') throw makeRouteErr('no_route', 200);
  const routes = (j.routes || []).slice(0, useWantAlts ? 3 : 1);
  if (!routes.length) throw makeRouteErr('no_route', 200);
  return routes.map((o) => {
    const pts = o.geometry.coordinates.map((x) => ({ lat: x[1], lng: x[0], alt: null }));
    const ms = HikeMath.calcRouteEtaMs({ distanceM: o.distance, profile: targetPf, routerDurationSec: targetPf === 'car' ? o.duration : null });
    const turns = HikeMath.parseOsrmTurns(o.legs, pts);
    const steps = (o.legs || []).flatMap((l) => (l && Array.isArray(l.steps) ? l.steps : []));
    const roadNames = steps.flatMap((s) => [s && s.ref, s && s.name].filter(Boolean));
    const unnamedTurns = countOsrmUnnamedTurns(steps);
    const hasHighway = hasOsrmHighway(steps);
    const unpavedM = targetPf === 'car' ? sumOsrmUnpavedM(steps) : 0;
    return { pts, d: o.distance, up: 0, dn: 0, durSec: targetPf === 'car' ? o.duration : null, ms, prof: targetPf, turns, unnamedTurns, hasHighway, unpavedM, unpavedHint: false, via: targetPf === 'car' ? HikeMath.extractRouteCorridorLabel(roadNames) : '', engine: 'osrm' };
  });
}

export function parseBrouterFeature(j, targetPf) {
  const f = j && Array.isArray(j.features) ? j.features[0] : null;
  if (!f || !f.geometry || !Array.isArray(f.geometry.coordinates) || f.geometry.coordinates.length < 2) throw makeRouteErr('no_route', 200);
  const pts = f.geometry.coordinates.map((x) => ({ lat: x[1], lng: x[0], alt: x[2] }));
  const d = +f.properties['track-length'] || stats(pts).d, [up, dn] = asc(pts.map((p) => p.alt));
  const durSec = targetPf === 'car' && f.properties['total-time'] ? Number(f.properties['total-time']) : null;
  const ms = HikeMath.calcRouteEtaMs({ distanceM: d, ascentM: up, profile: targetPf, routerDurationSec: durSec });
  return { pts, d, up, dn, durSec, ms, prof: targetPf, turns: HikeMath.parseBrouterTurns(f.properties && f.properties.voicehints, pts), via: '', unpavedM: 0, unpavedHint: false, engine: 'brouter' };
}

export function runAltsSupplement(baseAlts, tasks, targetPf = 'car', opts = null) {
  if (!Array.isArray(baseAlts) || !baseAlts.length || baseAlts.length >= 3) return false;
  if (baseAlts[0].direct || baseAlts[0].mode === 'direct') return false;
  const p1 = Array.isArray(tasks) ? tasks : [];
  const p2 = opts && Array.isArray(opts.phase2Tasks) ? opts.phase2Tasks : [];
  if (!p1.length && !p2.length) return false;
  const onAltsUpdate = opts && typeof opts.onAltsUpdate === 'function' ? opts.onAltsUpdate : null;
  if (!onAltsUpdate) return false;
  const extSignal = opts && opts.extSignal ? opts.extSignal : null;
  if ((extSignal && extSignal.aborted) || (typeof navigator !== 'undefined' && navigator.onLine === false)) return false;

  const maxBudget = Math.max(4500, Math.min(6500, Number(opts && opts.maxTimeoutMs) || 6500));
  const budgetMs = Math.max(1200, Math.min(maxBudget, Number(opts && opts.timeoutMs) || 4500));
  const startedAt = Date.now();
  const supCtrl = new AbortController();
  const detachExt = attachParentAbort(supCtrl, extSignal);
  let finished = false;
  let doneEmitted = false;
  let emittedCount = baseAlts.length;
  let latestMerged = baseAlts.slice();
  const pool = baseAlts.slice();

  const emitDone = () => {
    if (doneEmitted || (extSignal && extSignal.aborted)) return;
    doneEmitted = true;
    try { onAltsUpdate(latestMerged, { done: true }); } catch (e) {}
  };

  const cleanup = (shouldEmitDone = false) => {
    if (finished) return;
    finished = true;
    clearTimeout(hardTm);
    detachExt();
    try { supCtrl.abort(); } catch (e) {}
    if (shouldEmitDone) emitDone();
  };

  const ingest = (incoming) => {
    if (finished || supCtrl.signal.aborted || (extSignal && extSignal.aborted)) return;
    const list = Array.isArray(incoming) ? incoming : (incoming ? [incoming] : []);
    let added = false;
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if (r && !r.direct && Array.isArray(r.pts) && r.pts.length >= 2 && !pool.includes(r)) { pool.push(r); added = true; }
    }
    if (!added) return;
    const hm = globalThis.HikeMath;
    const merged = hm && typeof hm.rankAndDedupeRouteAlts === 'function'
      ? hm.rankAndDedupeRouteAlts(pool, targetPf)
      : (hm && typeof hm.rankRouteAlternatives === 'function' ? hm.rankRouteAlternatives(pool, targetPf) : pool.slice(0, 3));
    const changed = merged.length !== latestMerged.length || merged.some((r, idx) => r !== latestMerged[idx]);
    if (changed) {
      emittedCount = merged.length;
      latestMerged = merged;
      if (emittedCount >= 3) {
        doneEmitted = true;
        try { onAltsUpdate(merged, { done: true }); } catch (e) {}
        cleanup(false);
      } else {
        try { onAltsUpdate(merged, { done: false }); } catch (e) {}
      }
    }
  };

  const hardTm = setTimeout(() => cleanup(true), budgetMs);

  Promise.resolve().then(async () => {
    if (finished || supCtrl.signal.aborted || (extSignal && extSignal.aborted)) { cleanup(false); return; }
    if (p1.length) {
      await Promise.all(p1.map((fn) => Promise.resolve().then(() => fn(supCtrl.signal)).then(ingest).catch(() => {})));
    }
    if (!finished && emittedCount < 3 && p2.length && !(extSignal && extSignal.aborted)) {
      for (let i = 0; i < p2.length; i++) {
        if (finished || emittedCount >= 3 || supCtrl.signal.aborted || (extSignal && extSignal.aborted)) break;
        const remMs = budgetMs - (Date.now() - startedAt);
        if (remMs < 400) break;
        try {
          const val = await p2[i](supCtrl.signal, Math.max(400, remMs - 100));
          ingest(val);
        } catch (e) {}
      }
    }
    cleanup(true);
  });
  return true;
}

export const runCarAltsSupplement = (baseAlts, tasks, opts) => runAltsSupplement(baseAlts, tasks, 'car', opts);
