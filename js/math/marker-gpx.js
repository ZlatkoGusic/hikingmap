// ViaPeak — Pure GPX 1.1 Waypoint Serialization & Parsing with Tags + Note Round-Trip (0 window, 0 DOM, <= 350 lines)
import {
  getMarkerCategory,
  normalizeMarkerCategory,
  normalizeMarkerColor,
  normalizeMarkerTags
} from './marker-presets.js';
import {
  isValidMarkerCoords,
  normalizeMarker
} from './marker-model.js';

const TAGS_PREFIX = 'Oznake: ';

function xmlEscape(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function xmlUnescape(s) {
  return String(s == null ? '' : s)
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
}

function formatGpxDesc(tags, note) {
  const cleanTags = normalizeMarkerTags(tags);
  const cleanNote = typeof note === 'string' ? note.trim() : '';
  const parts = [];
  if (cleanTags.length) parts.push(TAGS_PREFIX + cleanTags.join(', '));
  if (cleanNote) parts.push(cleanNote);
  return parts.join('\n');
}

function parseGpxDesc(rawDesc) {
  const text = typeof rawDesc === 'string' ? rawDesc.trim() : '';
  if (!text) return { tags: [], note: '' };
  const lines = text.split(/\r?\n/);
  const first = lines[0] || '';
  if (first.indexOf(TAGS_PREFIX) === 0) {
    const rawTags = first.slice(TAGS_PREFIX.length).split(',').map(s => s.trim()).filter(Boolean);
    const note = lines.slice(1).join('\n').trim();
    return { tags: normalizeMarkerTags(rawTags), note };
  }
  return { tags: [], note: text };
}

export function serializeMarkersToGpx(markers = [], opts = {}) {
  const list = Array.isArray(markers) ? markers : [markers];
  const creator = xmlEscape(opts.creator || 'ViaPeak');
  const wpts = [];
  for (let i = 0; i < list.length; i++) {
    const m = normalizeMarker(list[i]);
    if (!m) continue;
    const catDef = getMarkerCategory(m.cat);
    const descTxt = formatGpxDesc(m.tags, m.note);
    const parts = [
      '<wpt lat="' + m.lat.toFixed(6) + '" lon="' + m.lon.toFixed(6) + '">'
    ];
    if (m.ele !== null) parts.push('<ele>' + m.ele + '</ele>');
    if (m.createdAt > 0) parts.push('<time>' + new Date(m.createdAt).toISOString() + '</time>');
    parts.push('<name>' + xmlEscape(m.name) + '</name>');
    if (descTxt) parts.push('<desc>' + xmlEscape(descTxt) + '</desc>');
    parts.push('<sym>' + xmlEscape(catDef.gpxSym) + '</sym>');
    parts.push('<type>' + xmlEscape('viapeak:' + m.cat + ':' + m.color) + '</type>');
    parts.push('</wpt>');
    wpts.push(parts.join(''));
  }
  return '<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="' + creator +
    '" xmlns="http://www.topografix.com/GPX/1/1">' + wpts.join('') + '</gpx>';
}

function readTag(body, tag) {
  const m = body.match(new RegExp('<' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + tag + '>', 'i'));
  return m ? xmlUnescape(m[1].trim()) : '';
}

function readAttr(attrs, name) {
  const m = attrs.match(new RegExp('\\b' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')', 'i'));
  return m ? (m[1] !== undefined ? m[1] : m[2]) : '';
}

export function parseGpxWaypoints(xml, opts = {}) {
  if (typeof xml !== 'string' || !xml.trim()) return [];
  const out = [];
  const nowMs = Number.isFinite(opts.nowMs) ? opts.nowMs : 0;
  const re = /<wpt\b([^>]*?)(?:\/>|>([\s\S]*?)<\/wpt>)/gi;
  let match;
  let idx = 0;
  while ((match = re.exec(xml)) !== null) {
    const attrs = match[1] || '';
    const body = match[2] || '';
    const lat = Number(readAttr(attrs, 'lat'));
    const lon = Number(readAttr(attrs, 'lon'));
    if (!isValidMarkerCoords(lat, lon)) continue;
    const eleStr = readTag(body, 'ele');
    const eleNum = eleStr !== '' ? Number(eleStr) : null;
    const hasEle = eleNum !== null && Number.isFinite(eleNum) && eleNum >= -500 && eleNum <= 9000;
    const timeStr = readTag(body, 'time');
    const name = readTag(body, 'name');
    const descParsed = parseGpxDesc(readTag(body, 'desc'));
    const sym = readTag(body, 'sym');
    const typeStr = readTag(body, 'type');
    let catRaw = typeStr || sym;
    let colRaw = '';
    const vpMatch = typeStr.match(/^viapeak:([a-z0-9_-]+)(?::([a-z0-9_-]+))?$/i);
    if (vpMatch) {
      catRaw = vpMatch[1];
      colRaw = vpMatch[2] || '';
    }
    const cat = normalizeMarkerCategory(catRaw);
    const color = normalizeMarkerColor(colRaw, cat);
    const m = normalizeMarker({
      id: 'gpx_' + (nowMs ? nowMs + idx : idx + 1) + '_' + Math.abs(Math.round(lat * 1e5)) + '_' + Math.abs(Math.round(lon * 1e5)),
      name: name || getMarkerCategory(cat).label,
      lat,
      lon,
      ele: hasEle ? Math.round(eleNum) : null,
      eleSource: hasEle ? 'gpx' : null,
      cat,
      color,
      tags: descParsed.tags,
      note: descParsed.note,
      createdAt: timeStr || (nowMs ? nowMs + idx : 0)
    }, { nowMs: nowMs ? nowMs + idx : 0 });
    if (m) out.push(m);
    idx++;
  }
  return out;
}
