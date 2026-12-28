// ViaPeak — Tactical Hybrid Route Planner GPX 1.1 Serializer (pure math, 0 DOM/window)
import { mt } from './tools-i18n.js';

function escXml(val) {
  return String(val == null ? '' : val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function pinCode(idx) {
  const n = Math.max(0, Math.floor(Number(idx) || 0));
  if (n < 26) return String.fromCharCode(65 + n);
  return String.fromCharCode(65 + Math.floor(n / 26) - 1) + String.fromCharCode(65 + (n % 26));
}

function fmtEleTag(ele) {
  return ele != null && Number.isFinite(Number(ele)) ? '<ele>' + Number(ele).toFixed(1) + '</ele>' : '';
}

function buildWptTag(wpt) {
  const lat = Number(wpt.lat);
  const lng = Number(wpt.lng !== undefined ? wpt.lng : wpt.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return '';
  const ele = fmtEleTag(wpt.eleM !== undefined ? wpt.eleM : wpt.alt);
  const name = wpt.name ? '<name>' + escXml(wpt.name) + '</name>' : '';
  const sym = wpt.sym ? '<sym>' + escXml(wpt.sym) + '</sym>' : '';
  const type = wpt.type ? '<type>' + escXml(wpt.type) + '</type>' : '';
  return '  <wpt lat="' + lat.toFixed(6) + '" lon="' + lng.toFixed(6) + '">' + ele + name + sym + type + '</wpt>';
}

export function serializePlannedRouteGpx(route, lang) {
  const r = route && typeof route === 'object' ? route : {};
  const l = lang || r.lang || 'bs';
  const name = typeof r.name === 'string' && r.name.trim() ? r.name.trim() : mt('gpx.plannedRoute', l);
  const desc = typeof r.desc === 'string' && r.desc.trim() ? r.desc.trim() : '';
  const waypoints = Array.isArray(r.waypoints) ? r.waypoints : [];
  const projectedMarkers = Array.isArray(r.projectedMarkers) ? r.projectedMarkers : [];
  const trackPts = Array.isArray(r.pts) ? r.pts : [];

  const seenKeys = new Set();
  const wptLines = [];

  for (let i = 0; i < waypoints.length; i++) {
    const wp = waypoints[i];
    if (!wp || !Number.isFinite(Number(wp.lat)) || !Number.isFinite(Number(wp.lng !== undefined ? wp.lng : wp.lon))) continue;
    const lat = Number(wp.lat);
    const lng = Number(wp.lng !== undefined ? wp.lng : wp.lon);
    const key = wp.markerId ? 'id:' + wp.markerId : lat.toFixed(5) + ',' + lng.toFixed(5);
    seenKeys.add(key);
    const label = wp.label && wp.label.trim() ? wp.label.trim() : mt('gpx.pointPrefix', l, { code: pinCode(i) });
    wptLines.push(buildWptTag({
      lat,
      lng,
      eleM: wp.eleM !== undefined ? wp.eleM : wp.alt,
      name: label,
      sym: i === 0 ? 'Flag, Green' : (i === waypoints.length - 1 ? 'Flag, Red' : 'Waypoint'),
      type: 'route-waypoint'
    }));
  }

  for (let i = 0; i < projectedMarkers.length; i++) {
    const mk = projectedMarkers[i];
    if (!mk || !Number.isFinite(Number(mk.lat)) || !Number.isFinite(Number(mk.lng !== undefined ? mk.lng : mk.lon))) continue;
    const lat = Number(mk.lat);
    const lng = Number(mk.lng !== undefined ? mk.lng : mk.lon);
    const key = mk.id ? 'id:' + mk.id : lat.toFixed(5) + ',' + lng.toFixed(5);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    wptLines.push(buildWptTag({
      lat,
      lng,
      eleM: mk.eleM !== undefined ? mk.eleM : mk.alt,
      name: mk.name || mk.category || 'Marker',
      sym: mk.category || 'pin',
      type: 'corridor-marker'
    }));
  }

  const trkLines = [];
  for (let i = 0; i < trackPts.length; i++) {
    const p = trackPts[i];
    if (!p) continue;
    const lat = Number(p.lat);
    const lng = Number(p.lng !== undefined ? p.lng : p.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const ele = fmtEleTag(p.eleM !== undefined ? p.eleM : p.alt);
    trkLines.push('      <trkpt lat="' + lat.toFixed(6) + '" lon="' + lng.toFixed(6) + '">' + ele + '</trkpt>');
  }

  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="ViaPeak" xmlns="http://www.topografix.com/GPX/1/1">'
  ];
  if (wptLines.length) lines.push(wptLines.join('\n'));
  lines.push('  <trk>');
  lines.push('    <name>' + escXml(name) + '</name>');
  if (desc) lines.push('    <desc>' + escXml(desc) + '</desc>');
  lines.push('    <trkseg>');
  if (trkLines.length) lines.push(trkLines.join('\n'));
  lines.push('    </trkseg>');
  lines.push('  </trk>');
  lines.push('</gpx>');
  return lines.join('\n');
}
