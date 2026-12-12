// ViaPeak — MapLibre Bridge AlpTopo Detail & Segment Distance Sync (Level 1: depends only on ./protocols.js)
import { loadDetailTileFeatures } from './protocols.js';

export function scheduleDetailSync(adapter) {
  if (!adapter._styleReady || !adapter._ml) return;
  if (adapter._detailTimer) clearTimeout(adapter._detailTimer);
  adapter._detailTimer = setTimeout(() => {
    adapter._detailTimer = 0;
    if (adapter.isTerrainTransitioning() || (adapter._ml.isZooming && adapter._ml.isZooming())) return;
    adapter._syncAlpTopoDetail();
  }, 180);
}

export async function syncAlpTopoDetail(adapter) {
  if (!adapter._styleReady || !adapter._ml || (adapter._ml.isZooming && adapter._ml.isZooming())) return;
  const trailSrc = adapter._ml.getSource('alptopo-detail-trails');
  const roadSrc = adapter._ml.getSource('alptopo-detail-roads');
  const poiSrc = adapter._ml.getSource('alptopo-detail-pois');
  if (!trailSrc || !poiSrc) return;

  const zMl = adapter._ml.getZoom();
  if (!Number.isFinite(zMl) || adapter._activeBase !== 'alptopo' || zMl < 10 || zMl >= 14) {
    if (adapter._detailAbort) { try { adapter._detailAbort.abort(); } catch (e) {} adapter._detailAbort = null; }
    if (adapter._detailActiveKey) {
      adapter._detailActiveKey = '';
      const emptyFc = { type: 'FeatureCollection', features: [] };
      try {
        trailSrc.setData(emptyFc);
        if (roadSrc) roadSrc.setData(emptyFc);
        poiSrc.setData(emptyFc);
      } catch (err) {}
    }
    return;
  }

  const b = adapter._ml.getBounds();
  const center = adapter._ml.getCenter();
  if (!center || !Number.isFinite(center.lat) || !Number.isFinite(center.lng)) return;
  const pitch = typeof adapter._ml.getPitch === 'function' ? adapter._ml.getPitch() : 0;
  const sLat = Math.max(-85, Math.min(85, b.getSouth()));
  const nLat = Math.max(-85, Math.min(85, b.getNorth()));
  const wLng = Math.max(-180, Math.min(180, b.getWest()));
  const eLng = Math.max(-180, Math.min(180, b.getEast()));
  if (!Number.isFinite(sLat) || !Number.isFinite(nLat) || !Number.isFinite(wLng) || !Number.isFinite(eLng)) return;

  const rangeForZ = (tz) => {
    const n = Math.pow(2, tz);
    const lngToX = (lg) => Math.max(0, Math.min(n - 1, Math.floor(((lg + 180) / 360) * n)));
    const latToY = (lt) => {
      const r = lt * Math.PI / 180;
      return Math.max(0, Math.min(n - 1, Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n)));
    };
    const cx = lngToX(center.lng);
    const cy = latToY(center.lat);
    // In 3D (pitch > 10°), getBounds() stretches far toward the horizon and shifts on every bearing change.
    // Anchor the tile window strictly around camera center (cx, cy) so 3D rotation never rebuilds or drops foreground trails!
    if (pitch > 10) {
      const half = tz === 14 ? 3 : 3;
      const x0 = Math.max(0, cx - half), x1 = Math.min(n - 1, cx + half);
      const y0 = Math.max(0, cy - half), y1 = Math.min(n - 1, cy + half);
      return { z: tz, x0, x1, y0, y1, count: (x1 - x0 + 1) * (y1 - y0 + 1), cx, cy };
    }
    const x0 = lngToX(wLng), x1 = lngToX(eLng);
    const y0 = latToY(nLat), y1 = latToY(sLat);
    return { z: tz, x0, x1, y0, y1, count: (x1 - x0 + 1) * (y1 - y0 + 1), cx, cy };
  };

  // Full Z14 tiles whenever zMl >= 11.75 (strictly guarantees complete Z14 forest track network at zMl >= 12)
  // or small viewports (<= 36 tiles). Only use lightweight Z13 for wide/3D views at Z10..11.75 (hiking trails only).
  let rng = rangeForZ(14);
  if (zMl < 11.75 && (rng.count > 36 || pitch > 10)) {
    rng = rangeForZ(13);
  }
  const maxTiles = pitch > 10 ? 49 : 81;
  if (rng.count > maxTiles) {
    const n = Math.pow(2, rng.z);
    const half = pitch > 10 ? 3 : 4;
    const x0 = Math.max(0, rng.cx - half), x1 = Math.min(n - 1, rng.cx + half);
    const y0 = Math.max(0, rng.cy - half), y1 = Math.min(n - 1, rng.cy + half);
    rng = { z: rng.z, x0, x1, y0, y1, count: (x1 - x0 + 1) * (y1 - y0 + 1), cx: rng.cx, cy: rng.cy };
  }

  const wantRoads = zMl >= 10;
  const wantPois = zMl >= 11.75 && rng.z === 14;
  const viewKey = rng.z + ':' + rng.x0 + ',' + rng.y0 + ',' + rng.x1 + ',' + rng.y1 + ':' + (wantPois ? 'p' : '') + (wantRoads ? 'r' : 't');
  if (viewKey === adapter._detailActiveKey) return;

  if (adapter._detailAbort) { try { adapter._detailAbort.abort(); } catch (e) {} }
  const ac = new AbortController();
  adapter._detailAbort = ac;
  const seq = ++adapter._detailSeq;

  const coords = [];
  for (let x = rng.x0; x <= rng.x1; x++) {
    for (let y = rng.y0; y <= rng.y1; y++) {
      coords.push([x, y]);
    }
  }

  const trails = [];
  const roads = [];
  const pois = [];
  let cursor = 0;
  const workers = [];
  const concurrency = Math.min(3, coords.length);
  for (let w = 0; w < concurrency; w++) {
    workers.push((async () => {
      while (cursor < coords.length) {
        if (seq !== adapter._detailSeq) return;
        const [tx, ty] = coords[cursor++];
        const res = await loadDetailTileFeatures(rng.z, tx, ty, ac);
        if (seq !== adapter._detailSeq) return;
        for (let i = 0; i < res.trails.length; i++) trails.push(res.trails[i]);
        if (wantRoads && res.roads) {
          for (let i = 0; i < res.roads.length; i++) roads.push(res.roads[i]);
        }
        if (wantPois) {
          for (let i = 0; i < res.pois.length; i++) pois.push(res.pois[i]);
        }
      }
    })());
  }
  await Promise.all(workers);
  if (seq !== adapter._detailSeq || adapter.isTerrainTransitioning()) return;
  adapter._detailActiveKey = viewKey;
  trailSrc.setData({ type: 'FeatureCollection', features: trails });
  if (roadSrc) roadSrc.setData({ type: 'FeatureCollection', features: roads });
  poiSrc.setData({ type: 'FeatureCollection', features: pois });
}

export function scheduleSegDistSync(adapter) {
  if (!adapter._styleReady || !adapter._ml) return;
  if (adapter._distTimer) clearTimeout(adapter._distTimer);
  adapter._distTimer = setTimeout(() => {
    adapter._distTimer = 0;
    if (adapter.isTerrainTransitioning() || (adapter._ml.isZooming && adapter._ml.isZooming())) return;
    adapter._syncSegDistances();
  }, 280);
}

export async function syncSegDistances(adapter) {
  if (!adapter._styleReady || !adapter._ml || (adapter._ml.isZooming && adapter._ml.isZooming())) return;
  const distSrc = adapter._ml.getSource('alptopo-seg-distances');
  if (!distSrc) return;

  const hm = globalThis.HikeMath;
  const zMl = adapter._ml.getZoom();
  if (
    !Number.isFinite(zMl) ||
    adapter._activeBase !== 'alptopo' ||
    zMl < 13 ||
    !hm ||
    typeof hm.buildRoadSegmentDistanceLabels !== 'function'
  ) {
    if (adapter._distAbort) { try { adapter._distAbort.abort(); } catch (e) {} adapter._distAbort = null; }
    if (adapter._distActiveKey) {
      adapter._distActiveKey = '';
      try { distSrc.setData({ type: 'FeatureCollection', features: [] }); } catch (err) {}
    }
    return;
  }

  const center = adapter._ml.getCenter();
  if (!center || !Number.isFinite(center.lat) || !Number.isFinite(center.lng)) return;
  const b = adapter._ml.getBounds();
  const pitch = typeof adapter._ml.getPitch === 'function' ? adapter._ml.getPitch() : 0;
  const tz = 14;
  const n = Math.pow(2, tz);
  const lngToX = (lg) => Math.max(0, Math.min(n - 1, Math.floor(((lg + 180) / 360) * n)));
  const latToY = (lt) => {
    const r = Math.max(-85, Math.min(85, lt)) * Math.PI / 180;
    return Math.max(0, Math.min(n - 1, Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n)));
  };

  const cx = lngToX(center.lng);
  const cy = latToY(center.lat);
  let x0, x1, y0, y1;
  if (pitch > 10) {
    // Stable 5x5 Z14 tile window around camera center in 3D so rotating never recomputes
    x0 = Math.max(0, cx - 2); x1 = Math.min(n - 1, cx + 2);
    y0 = Math.max(0, cy - 2); y1 = Math.min(n - 1, cy + 2);
  } else {
    x0 = lngToX(Math.max(-180, Math.min(180, b.getWest())));
    x1 = lngToX(Math.max(-180, Math.min(180, b.getEast())));
    y0 = latToY(Math.max(-85, Math.min(85, b.getNorth())));
    y1 = latToY(Math.max(-85, Math.min(85, b.getSouth())));
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 25) {
      x0 = Math.max(0, cx - 2); x1 = Math.min(n - 1, cx + 2);
      y0 = Math.max(0, cy - 2); y1 = Math.min(n - 1, cy + 2);
    }
  }

  const zBucket = zMl < 13.75 ? '13' : '14';
  const distKey = zBucket + ':' + x0 + ',' + y0 + ',' + x1 + ',' + y1;
  if (distKey === adapter._distActiveKey) return;

  if (adapter._distAbort) { try { adapter._distAbort.abort(); } catch (e) {} }
  const ac = new AbortController();
  adapter._distAbort = ac;
  const seq = ++adapter._distSeq;

  const coords = [];
  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y <= y1; y++) {
      coords.push([x, y]);
    }
  }

  const allLines = [];
  let cursor = 0;
  const workers = [];
  const concurrency = Math.min(3, coords.length);
  for (let w = 0; w < concurrency; w++) {
    workers.push((async () => {
      while (cursor < coords.length) {
        if (seq !== adapter._distSeq) return;
        const [tx, ty] = coords[cursor++];
        const res = await loadDetailTileFeatures(tz, tx, ty, ac);
        if (seq !== adapter._distSeq) return;
        if (res.trails) {
          for (let i = 0; i < res.trails.length; i++) allLines.push(res.trails[i]);
        }
        if (res.roads) {
          for (let i = 0; i < res.roads.length; i++) allLines.push(res.roads[i]);
        }
      }
    })());
  }
  await Promise.all(workers);
  if (seq !== adapter._distSeq || adapter.isTerrainTransitioning()) return;

  // Tile bounds matching the loaded tile window so labels stay valid across 3D rotations
  const tileToLng = (tx) => (tx / n) * 360 - 180;
  const tileToLat = (ty) => Math.atan(Math.sinh(Math.PI * (1 - 2 * ty / n))) * (180 / Math.PI);
  const tileBounds = {
    west: tileToLng(x0),
    east: tileToLng(x1 + 1),
    north: tileToLat(y0),
    south: tileToLat(y1 + 1)
  };

  const fc = hm.buildRoadSegmentDistanceLabels(allLines, {
    bounds: tileBounds,
    minDistM: zMl < 13.75 ? 220 : 150,
    maxLabels: 55,
    minLabelSpacingM: zMl < 14 ? 220 : 150
  });
  adapter._distActiveKey = distKey;
  distSrc.setData(fc);
}
