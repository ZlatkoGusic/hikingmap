// ViaPeak — Network Routing API (Valhalla, BRouter, OSRM & Offline Direct Fallback)

export async function routeSegAlts(a, b, pf, wantAlts = true, headingDeg = null) {
  const directFallback = () => [HikeMath.buildDirectSegment(a, b, pf)];
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return directFallback();

  const fetchWithTimeout = (url, init, ms) => {
    const c = new AbortController(), tm = setTimeout(() => c.abort(), ms || 8500);
    return fetch(url, Object.assign({}, init || {}, { signal: c.signal })).finally(() => clearTimeout(tm));
  };

  const valhalla = async (targetPf) => {
    const queryValhalla = async (relaxedFilter) => {
      const body = HikeMath.buildValhallaRequest(a, b, targetPf, { wantAlts, headingDeg, relaxedFilter });
      return fetchWithTimeout('https://valhalla1.openstreetmap.de/route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }, 9000);
    };
    let r = await queryValhalla(false);
    if (!r.ok && targetPf === 'car') {
      // Fallback without motorway/tunnel arrival filter if pin is directly on a highway/rest stop
      r = await queryValhalla(true);
    }
    if (!r.ok) throw 0;
    const j = await r.json();
    let parsed = [];
    if (j && Array.isArray(j.routes) && j.routes.length) {
      // Valhalla OSRM-formatted response (car profile: includes real OSM turn-lane guidance!)
      parsed = j.routes
        .filter(rt => rt && rt.geometry && Array.isArray(rt.legs) && rt.legs.length)
        .map(rt => {
          const pts = HikeMath.decodePolyline6(rt.geometry);
          const d = Math.round(Number(rt.distance) || 0) || stats(pts).d;
          const durSec = Number.isFinite(Number(rt.duration)) ? Number(rt.duration) : null;
          const ms = HikeMath.calcRouteEtaMs({ distanceM: d, profile: targetPf, routerDurationSec: targetPf === 'car' ? durSec : null });
          const turns = HikeMath.parseOsrmTurns(rt.legs, pts);
          const steps = rt.legs.flatMap(lg => (lg && Array.isArray(lg.steps) ? lg.steps : []));
          const roadNames = steps.flatMap(st => [st && st.ref, st && st.name].filter(v => typeof v === 'string' && v.trim()));
          const unnamedTurns = steps.filter(st => {
            const m = st && st.maneuver;
            if (!m) return false;
            const mt = String(m.type || '').toLowerCase();
            const md = String(m.modifier || '').toLowerCase();
            if (mt !== 'turn' && mt !== 'end of road') return false;
            if (md === 'straight' || !md) return false;
            return !(st.name && st.name.trim()) && !(st.ref && st.ref.trim());
          }).length;
          const via = targetPf === 'car' ? HikeMath.extractRouteCorridorLabel(roadNames) : '';
          const hasHighway = steps.some(st => /\b(A\d|M-\d|E\s?\d)/i.test((st && st.ref) || ''));
          return { pts, d, up: 0, dn: 0, durSec: targetPf === 'car' ? durSec : null, ms, prof: targetPf, turns, unnamedTurns, via, hasHighway, engine: 'valhalla' };
        });
    } else {
      const trips = [j && j.trip, ...((j && j.alternates) || []).map(x => x && x.trip)].filter(t => t && t.legs && t.legs[0] && t.legs[0].shape);
      parsed = trips.map(t => {
        const leg = t.legs[0];
        const pts = HikeMath.decodePolyline6(leg.shape);
        const d = Math.round(((t.summary && Number(t.summary.length)) || 0) * 1000) || stats(pts).d;
        const durSec = t.summary && Number.isFinite(Number(t.summary.time)) ? Number(t.summary.time) : null;
        const ms = HikeMath.calcRouteEtaMs({ distanceM: d, profile: targetPf, routerDurationSec: targetPf === 'car' ? durSec : null });
        const turns = HikeMath.parseValhallaTurns(t.legs, pts);
        const man = Array.isArray(leg.maneuvers) ? leg.maneuvers : [];
        const roadNames = man.flatMap(m => (m && Array.isArray(m.street_names) ? m.street_names : []));
        const unnamedTurns = man.filter(m => m && [9, 10, 11, 14, 15, 16].includes(Number(m.type)) && (!Array.isArray(m.street_names) || !m.street_names.length)).length;
        const via = targetPf === 'car' ? HikeMath.extractRouteCorridorLabel(roadNames) : '';
        const hasHighway = !!(t.summary && t.summary.has_highway);
        return { pts, d, up: 0, dn: 0, durSec: targetPf === 'car' ? durSec : null, ms, prof: targetPf, turns, unnamedTurns, via, hasHighway, engine: 'valhalla' };
      });
    }
    if (!parsed.length) throw 0;
    const ranked = HikeMath.rankRouteAlternatives(parsed, targetPf);
    if (!ranked.length) throw 0;
    return ranked;
  };

  const brouterProfile = async (bProf, targetPf, idx) => {
    const r = await fetchWithTimeout(
      'https://brouter.de/brouter?lonlats=' + a.lng + ',' + a.lat + '|' + b.lng + ',' + b.lat + '&profile=' + bProf + '&alternativeidx=' + idx + '&format=geojson&turnInstructionMode=3',
      null, 8500
    );
    if (!r.ok) throw 0;
    const f = (await r.json()).features[0];
    const pts = f.geometry.coordinates.map(x => ({ lat: x[1], lng: x[0], alt: x[2] }));
    const d = +f.properties['track-length'] || stats(pts).d;
    const [up, dn] = asc(pts.map(p => p.alt));
    const durSec = targetPf === 'car' && f.properties['total-time'] ? Number(f.properties['total-time']) : null;
    const ms = HikeMath.calcRouteEtaMs({ distanceM: d, ascentM: up, profile: targetPf, routerDurationSec: durSec });
    const turns = HikeMath.parseBrouterTurns(f.properties && f.properties.voicehints, pts);
    return { pts, d, up, dn, durSec, ms, prof: targetPf, turns, via: '', engine: 'brouter' };
  };

  const osm = (k, targetPf) => async () => {
    const r = await fetchWithTimeout(
      'https://routing.openstreetmap.de/routed-' + k + '/route/v1/driving/' + a.lng + ',' + a.lat + ';' + b.lng + ',' + b.lat + '?overview=full&geometries=geojson&steps=true&alternatives=' + (wantAlts ? 'true' : 'false'),
      null, 8500
    );
    if (!r.ok) throw 0;
    const j = await r.json();
    const routes = (j.routes || []).slice(0, wantAlts ? 3 : 1);
    if (!routes.length) throw 0;
    const parsed = routes.map(o => {
      const pts = o.geometry.coordinates.map(x => ({ lat: x[1], lng: x[0], alt: null }));
      const ms = HikeMath.calcRouteEtaMs({ distanceM: o.distance, profile: targetPf, routerDurationSec: targetPf === 'car' ? o.duration : null });
      const turns = HikeMath.parseOsrmTurns(o.legs, pts);
      const roadNames = (o.legs || []).flatMap(l => (l.steps || []).flatMap(s => [s.ref, s.name].filter(Boolean)));
      const via = targetPf === 'car' ? HikeMath.extractRouteCorridorLabel(roadNames) : '';
      return { pts, d: o.distance, up: 0, dn: 0, durSec: targetPf === 'car' ? o.duration : null, ms, prof: targetPf, turns, via, engine: 'osrm' };
    });
    const ranked = HikeMath.rankRouteAlternatives(parsed, targetPf);
    if (!ranked.length) throw 0;
    return ranked;
  };

  if (pf === 'trail') {
    const idxs = wantAlts ? [0, 1, 2] : [0];
    const res = await Promise.allSettled(idxs.map(idx => brouterProfile('hiking-mountain', 'trail', idx)));
    const raw = res.filter(x => x.status === 'fulfilled' && x.value && x.value.pts.length > 1).map(x => x.value);
    const ranked = HikeMath.rankRouteAlternatives(raw, 'trail');
    if (ranked.length) return ranked;
    try { return await valhalla('trail'); } catch (e) {}
    try { return await osm('foot', 'foot')(); } catch (e) { return directFallback(); }
  }

  if (pf === 'car') {
    try { return await valhalla('car'); } catch (e) {}
    try { return await osm('car', 'car')(); } catch (e) {}
    try {
      const bCar = await brouterProfile('car-fast', 'car', 0);
      if (bCar && bCar.pts && bCar.pts.length > 1) return [bCar];
    } catch (e) {}
    return directFallback();
  }

  // pf === 'foot'
  try { return await valhalla('foot'); } catch (e) {}
  try { return await osm('foot', 'foot')(); } catch (e) { return directFallback(); }
}
