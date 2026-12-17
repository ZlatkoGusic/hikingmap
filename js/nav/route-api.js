// ViaPeak — Network Routing API (Valhalla, OSRM, BRouter, Staggered Hedge Race, Real AbortSignal & Offline Fallback)

function makeRouteErr(kind, status = 0) {
  const err = new Error(kind);
  err.routeErrKind = kind;
  err.status = status;
  return err;
}

function classifyHttpStatus(status) {
  if (status === 429 || status >= 500 || status === 408 || status === 0) return 'busy';
  return 'no_route';
}

function attachParentAbort(ctrl, parentSignal) {
  if (!parentSignal) return () => {};
  if (parentSignal.aborted) { ctrl.abort(); return () => {}; }
  const onAbort = () => ctrl.abort();
  parentSignal.addEventListener('abort', onAbort, { once: true });
  return () => parentSignal.removeEventListener('abort', onAbort);
}

function runHedgedProviders(providers, opts) {
  const hedgeDelayMs = Math.max(250, Number(opts.hedgeDelayMs) || 1500);
  const hardTimeoutMs = Math.max(1000, Number(opts.hardTimeoutMs) || 6500);
  const extSignal = opts.extSignal || null;
  const onAllFailed = opts.onAllFailed;

  return new Promise((resolve) => {
    if (extSignal && extSignal.aborted) { resolve(onAllFailed('aborted')); return; }
    let settled = false;
    let launchedCount = 0;
    let failedCount = 0;
    let sawBusy = false;
    const started = new Array(providers.length).fill(false);
    const childCtrls = new Array(providers.length).fill(null);
    const timers = [];

    const clearAllTimers = () => {
      while (timers.length) clearTimeout(timers.pop());
    };
    const abortOthers = (winnerIdx) => {
      for (let i = 0; i < childCtrls.length; i++) {
        if (i !== winnerIdx && childCtrls[i]) {
          try { childCtrls[i].abort(); } catch (e) {}
        }
      }
    };
    const finish = (val, winnerIdx = -1) => {
      if (settled) return;
      settled = true;
      clearAllTimers();
      if (extSignal) extSignal.removeEventListener('abort', onExtAbort);
      abortOthers(winnerIdx);
      resolve(val);
    };
    const onExtAbort = () => finish(onAllFailed('aborted'));
    if (extSignal) extSignal.addEventListener('abort', onExtAbort, { once: true });

    const launch = (idx) => {
      if (settled || idx >= providers.length || started[idx]) return;
      started[idx] = true;
      launchedCount++;
      const ctrl = new AbortController();
      childCtrls[idx] = ctrl;
      Promise.resolve()
        .then(() => providers[idx](ctrl.signal))
        .then((res) => {
          if (settled) return;
          if (Array.isArray(res) && res.length && res[0] && Array.isArray(res[0].pts) && res[0].pts.length >= 2) {
            finish(res, idx);
            return;
          }
          throw makeRouteErr('no_route', 200);
        })
        .catch((err) => {
          if (settled) return;
          const kind = err && err.routeErrKind ? err.routeErrKind : (ctrl.signal.aborted ? 'aborted' : 'busy');
          if (kind === 'busy') sawBusy = true;
          failedCount++;
          const nextIdx = started.findIndex((s) => !s);
          if (nextIdx >= 0) {
            launch(nextIdx);
          } else if (failedCount >= launchedCount) {
            finish(onAllFailed(sawBusy ? 'busy' : 'no_route'));
          }
        });
    };

    timers.push(setTimeout(() => {
      if (!settled) finish(onAllFailed('busy'));
    }, hardTimeoutMs));
    for (let i = 1; i < providers.length; i++) {
      timers.push(setTimeout(() => launch(i), hedgeDelayMs * i));
    }
    launch(0);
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

  const fetchWithTimeout = (url, init, ms, parentSignal) => {
    const c = new AbortController();
    const detach = attachParentAbort(c, parentSignal || extSignal);
    if (c.signal.aborted) { detach(); return Promise.reject(makeRouteErr('aborted', 0)); }
    let timedOut = false;
    const tm = setTimeout(() => { timedOut = true; c.abort(); }, ms || 8500);
    return fetch(url, Object.assign({}, init || {}, { signal: c.signal }))
      .catch((err) => {
        if ((parentSignal && parentSignal.aborted) || (extSignal && extSignal.aborted)) throw makeRouteErr('aborted', 0);
        if (timedOut) throw makeRouteErr('busy', 408);
        throw makeRouteErr('busy', 0);
      })
      .finally(() => { clearTimeout(tm); detach(); });
  };

  const valhalla = async (targetPf, sig, timeoutMs = 9000) => {
    const queryValhalla = async (relaxedFilter) => {
      const body = HikeMath.buildValhallaRequest(a, b, targetPf, { wantAlts: useWantAlts, headingDeg, relaxedFilter, maxSnapRadiusM: snapM });
      return fetchWithTimeout('https://valhalla1.openstreetmap.de/route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }, timeoutMs, sig);
    };
    let r = await queryValhalla(false);
    if (!r.ok && targetPf === 'car' && r.status < 500 && r.status !== 429) r = await queryValhalla(true);
    if (!r.ok) throw makeRouteErr(classifyHttpStatus(r.status), r.status);
    const j = await r.json();
    let parsed = [];
    if (j && Array.isArray(j.routes) && j.routes.length) {
      parsed = j.routes
        .filter((rt) => rt && rt.geometry && Array.isArray(rt.legs) && rt.legs.length)
        .map((rt) => {
          const pts = HikeMath.decodePolyline6(rt.geometry);
          const d = Math.round(Number(rt.distance) || 0) || stats(pts).d;
          const durSec = Number.isFinite(Number(rt.duration)) ? Number(rt.duration) : null;
          const ms = HikeMath.calcRouteEtaMs({ distanceM: d, profile: targetPf, routerDurationSec: targetPf === 'car' ? durSec : null });
          const turns = HikeMath.parseOsrmTurns(rt.legs, pts);
          const steps = rt.legs.flatMap((lg) => (lg && Array.isArray(lg.steps) ? lg.steps : []));
          const roadNames = steps.flatMap((st) => [st && st.ref, st && st.name].filter((v) => typeof v === 'string' && v.trim()));
          const unnamedTurns = steps.filter((st) => {
            const m = st && st.maneuver;
            if (!m) return false;
            const mt = String(m.type || '').toLowerCase(), md = String(m.modifier || '').toLowerCase();
            if ((mt !== 'turn' && mt !== 'end of road') || md === 'straight' || !md) return false;
            return !(st.name && st.name.trim()) && !(st.ref && st.ref.trim());
          }).length;
          const via = targetPf === 'car' ? HikeMath.extractRouteCorridorLabel(roadNames) : '';
          const hasHighway = steps.some((st) => /\b(A\d|M-\d|E\s?\d)/i.test((st && st.ref) || ''));
          return { pts, d, up: 0, dn: 0, durSec: targetPf === 'car' ? durSec : null, ms, prof: targetPf, turns, unnamedTurns, via, hasHighway, engine: 'valhalla' };
        });
    } else {
      const trips = [j && j.trip, ...((j && j.alternates) || []).map((x) => x && x.trip)].filter((t) => t && t.legs && t.legs[0] && t.legs[0].shape);
      parsed = trips.map((t) => {
        const leg = t.legs[0];
        const pts = HikeMath.decodePolyline6(leg.shape);
        const d = Math.round(((t.summary && Number(t.summary.length)) || 0) * 1000) || stats(pts).d;
        const durSec = t.summary && Number.isFinite(Number(t.summary.time)) ? Number(t.summary.time) : null;
        const ms = HikeMath.calcRouteEtaMs({ distanceM: d, profile: targetPf, routerDurationSec: targetPf === 'car' ? durSec : null });
        const turns = HikeMath.parseValhallaTurns(t.legs, pts);
        const man = Array.isArray(leg.maneuvers) ? leg.maneuvers : [];
        const roadNames = man.flatMap((m) => (m && Array.isArray(m.street_names) ? m.street_names : []));
        const unnamedTurns = man.filter((m) => m && [9, 10, 11, 14, 15, 16].includes(Number(m.type)) && (!Array.isArray(m.street_names) || !m.street_names.length)).length;
        const via = targetPf === 'car' ? HikeMath.extractRouteCorridorLabel(roadNames) : '';
        const hasHighway = !!(t.summary && t.summary.has_highway);
        return { pts, d, up: 0, dn: 0, durSec: targetPf === 'car' ? durSec : null, ms, prof: targetPf, turns, unnamedTurns, via, hasHighway, engine: 'valhalla' };
      });
    }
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
    const f = j && Array.isArray(j.features) ? j.features[0] : null;
    if (!f || !f.geometry || !Array.isArray(f.geometry.coordinates) || f.geometry.coordinates.length < 2) throw makeRouteErr('no_route', 200);
    const pts = f.geometry.coordinates.map((x) => ({ lat: x[1], lng: x[0], alt: x[2] }));
    const d = +f.properties['track-length'] || stats(pts).d;
    const [up, dn] = asc(pts.map((p) => p.alt));
    const durSec = targetPf === 'car' && f.properties['total-time'] ? Number(f.properties['total-time']) : null;
    const ms = HikeMath.calcRouteEtaMs({ distanceM: d, ascentM: up, profile: targetPf, routerDurationSec: durSec });
    const turns = HikeMath.parseBrouterTurns(f.properties && f.properties.voicehints, pts);
    return { pts, d, up, dn, durSec, ms, prof: targetPf, turns, via: '', engine: 'brouter' };
  };

  const brouterTrail = async (sig, timeoutMs = 8500) => {
    const idxs = useWantAlts ? [0, 1, 2] : [0];
    const res = await Promise.allSettled(idxs.map((idx) => brouterProfile('hiking-mountain', 'trail', idx, sig, timeoutMs)));
    const raw = res.filter((x) => x.status === 'fulfilled' && x.value && x.value.pts.length > 1).map((x) => x.value);
    const ranked = HikeMath.rankRouteAlternatives(raw, 'trail');
    if (ranked.length) return ranked;
    const sawBusy = res.some((x) => x.status === 'rejected' && x.reason && x.reason.routeErrKind === 'busy');
    throw makeRouteErr(sawBusy ? 'busy' : 'no_route', 0);
  };

  const osm = (k, targetPf, sig, timeoutMs = 8500) => async () => {
    const radParam = snapM > 0 ? '&radiuses=' + snapM + ';' + snapM : '';
    const r = await fetchWithTimeout(
      'https://routing.openstreetmap.de/routed-' + k + '/route/v1/driving/' + a.lng + ',' + a.lat + ';' + b.lng + ',' + b.lat + '?overview=full&geometries=geojson&steps=true&alternatives=' + (useWantAlts ? 'true' : 'false') + radParam,
      null, timeoutMs, sig
    );
    if (!r.ok) throw makeRouteErr(classifyHttpStatus(r.status), r.status);
    const j = await r.json();
    if (j && j.code && j.code !== 'Ok') throw makeRouteErr('no_route', 200);
    const routes = (j.routes || []).slice(0, useWantAlts ? 3 : 1);
    if (!routes.length) throw makeRouteErr('no_route', 200);
    const parsed = routes.map((o) => {
      const pts = o.geometry.coordinates.map((x) => ({ lat: x[1], lng: x[0], alt: null }));
      const ms = HikeMath.calcRouteEtaMs({ distanceM: o.distance, profile: targetPf, routerDurationSec: targetPf === 'car' ? o.duration : null });
      const turns = HikeMath.parseOsrmTurns(o.legs, pts);
      const roadNames = (o.legs || []).flatMap((l) => (l.steps || []).flatMap((s) => [s.ref, s.name].filter(Boolean)));
      const via = targetPf === 'car' ? HikeMath.extractRouteCorridorLabel(roadNames) : '';
      return { pts, d: o.distance, up: 0, dn: 0, durSec: targetPf === 'car' ? o.duration : null, ms, prof: targetPf, turns, via, engine: 'osrm' };
    });
    const ranked = HikeMath.rankRouteAlternatives(parsed, targetPf);
    if (!ranked.length) throw makeRouteErr('no_route', 200);
    return ranked;
  };

  if (pf === 'trail') {
    if (opts && opts.hedged) {
      const hardMs = Math.min(6500, Math.max(1000, Number(opts.hardTimeoutMs) || 6500));
      const delayMs = Math.max(250, Number(opts.hedgeDelayMs) || 1500);
      return runHedgedProviders([
        (sig) => valhalla('trail', sig, hardMs),
        (sig) => osm('foot', 'foot', sig, hardMs)(),
        (sig) => brouterTrail(sig, hardMs)
      ], { hedgeDelayMs: delayMs, hardTimeoutMs: hardMs, extSignal, onAllFailed: directFallback });
    }
    try { return await brouterTrail(extSignal); } catch (e) {}
    try { return await valhalla('trail', extSignal); } catch (e) {}
    try { return await osm('foot', 'foot', extSignal)(); } catch (e) { return directFallback('no_route'); }
  }

  if (pf === 'car') {
    try { return await valhalla('car', extSignal); } catch (e) {}
    try { return await osm('car', 'car', extSignal)(); } catch (e) {}
    try {
      const bCar = await brouterProfile('car-fast', 'car', 0, extSignal);
      if (bCar && bCar.pts && bCar.pts.length > 1) return [bCar];
    } catch (e) {}
    return directFallback('no_route');
  }

  try { return await valhalla('foot', extSignal); } catch (e) {}
  try { return await osm('foot', 'foot', extSignal)(); } catch (e) { return directFallback('no_route'); }
}
