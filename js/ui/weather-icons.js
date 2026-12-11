// ViaPeak — 5-Day Weather Helpers, SVG Weather Icons & Ensemble Series Builder (Level 1, uses only ./state.js)
import { uiState, WX_TEMP_STOPS } from './state.js';

export function wxShiftDate(datumStr, days) {
  const [g, m, d] = datumStr.split('-').map(Number);
  const dt = new Date(g, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function wxParseTime(apiStr) {
  return new Date(apiStr + 'Z');
}

export function wxIsSnow(code) {
  return (code >= 71 && code <= 77) || code === 85 || code === 86;
}

export function wxEstCloud(code) {
  if (code === 0) return 5;
  if (code === 1) return 25;
  if (code === 2) return 55;
  if (code === 3) return 95;
  if (code === 45 || code === 48) return 90;
  if (code >= 51) return 90;
  return 50;
}

export function wxTempColor(temp) {
  const s = WX_TEMP_STOPS;
  if (temp <= s[0].t) return `rgb(${s[0].c.join(',')})`;
  for (let i = 0; i < s.length - 1; i++) {
    if (temp >= s[i].t && temp <= s[i + 1].t) {
      const f = (temp - s[i].t) / (s[i + 1].t - s[i].t);
      const c = s[i].c.map((v, k) => Math.round(v + (s[i + 1].c[k] - v) * f));
      return `rgb(${c[0]},${c[1]},${c[2]})`;
    }
  }
  return `rgb(${s[s.length - 1].c.join(',')})`;
}

export function wxSmoothPath(pts) {
  if (!pts || !pts.length) return '';
  if (pts.length === 1) return `M ${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  let d = `M ${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1x = p1.x + (p2.x - p0.x) / 6, c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6, c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }
  return d;
}

export function wxFindDaily(daily, base, idx) {
  const ms = HikeMath.WEATHER_MODELS;
  for (let i = 0; i < ms.length; i++) {
    const arr = daily[base + '_' + ms[i]];
    if (arr && arr[idx] != null) return arr[idx];
  }
  return daily[base] ? daily[base][idx] : null;
}

export function wxIconVariant(code, dark, mm) {
  if (code === 0) return dark ? 'vedro_noc' : 'vedro_dan';
  if (code === 1) return dark ? 'malo_oblacno_noc' : 'malo_oblacno_dan';
  if (code === 2) return dark ? 'umjereno_oblacno_noc' : 'umjereno_oblacno_dan';
  if (code === 3) return 'oblacno';
  if (code === 45) return 'magla';
  if (code === 48) return 'ledena_magla';
  if (code === 51) return 'rosulja_slaba';
  if (code === 53) return 'rosulja_srednja';
  if (code === 55) return 'rosulja_jaka';
  if (code === 56 || code === 66) return 'ledena_kisa_slaba';
  if (code === 57 || code === 67) return 'ledena_kisa_jaka';
  if (code >= 61 && code <= 65) {
    if (code === 65 || mm >= 3.5) return 'kisa_jaka';
    if (code === 63 || mm >= 1.2) return 'kisa_srednja';
    return 'kisa_slaba';
  }
  if (code >= 80 && code <= 82) {
    if (code === 82 || mm >= 4.0) return dark ? 'pljusak_jak_noc' : 'pljusak_jak_dan';
    if (code === 81 || mm >= 1.5) return dark ? 'pljusak_srednji_noc' : 'pljusak_srednji_dan';
    return dark ? 'pljusak_slab_noc' : 'pljusak_slab_dan';
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    if (code === 75 || code === 86 || mm >= 2.5) return 'snijeg_jak';
    if (code === 73 || code === 77 || mm >= 1.0) return 'snijeg_srednji';
    return 'snijeg_slab';
  }
  if (code === 95) return mm >= 4.0 ? 'nevrijeme_jako' : 'grmljavina';
  if (code >= 96) return 'nevrijeme_grad';
  return dark ? 'malo_oblacno_noc' : 'malo_oblacno_dan';
}

export function wxIconInner(code, dark, mm, uid) {
  const v = wxIconVariant(code, dark, mm || 0);
  const defs = `<defs>
    <radialGradient id="wxSun_${uid}" cx="35%" cy="30%" r="65%"><stop offset="0%" stop-color="#fef08a"/><stop offset="55%" stop-color="#facc15"/><stop offset="100%" stop-color="#ea580c"/></radialGradient>
    <radialGradient id="wxMoon_${uid}" cx="35%" cy="30%" r="70%"><stop offset="0%" stop-color="#fef9c3"/><stop offset="60%" stop-color="#fde047"/><stop offset="100%" stop-color="#ca8a04"/></radialGradient>
    <linearGradient id="wxCL_${uid}" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#ffffff"/><stop offset="60%" stop-color="#e2e8f0"/><stop offset="100%" stop-color="#94a3b8"/></linearGradient>
    <linearGradient id="wxCM_${uid}" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#f1f5f9"/><stop offset="55%" stop-color="#94a3b8"/><stop offset="100%" stop-color="#475569"/></linearGradient>
    <linearGradient id="wxCD_${uid}" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#64748b"/><stop offset="55%" stop-color="#334155"/><stop offset="100%" stop-color="#0f172a"/></linearGradient>
    <linearGradient id="wxDL_${uid}" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#7dd3fc"/><stop offset="100%" stop-color="#2563eb"/></linearGradient>
    <linearGradient id="wxDH_${uid}" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#38bdf8"/><stop offset="100%" stop-color="#1d4ed8"/></linearGradient>
    <linearGradient id="wxBt_${uid}" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#fef08a"/><stop offset="55%" stop-color="#facc15"/><stop offset="100%" stop-color="#ea580c"/></linearGradient>
  </defs>`;
  const sun = (cx, cy, r) => {
    let rays = '';
    for (let a = 0; a < 360; a += 45) {
      const rd = a * Math.PI / 180;
      rays += `<line x1="${(cx + Math.cos(rd) * (r + 3.2)).toFixed(1)}" y1="${(cy + Math.sin(rd) * (r + 3.2)).toFixed(1)}" x2="${(cx + Math.cos(rd) * (r + 7.2)).toFixed(1)}" y2="${(cy + Math.sin(rd) * (r + 7.2)).toFixed(1)}" stroke="#f59e0b" stroke-width="2.8" stroke-linecap="round"/>`;
    }
    return `<g>${rays}<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#wxSun_${uid})"/></g>`;
  };
  const moon = (tx, ty, sc) => `<g transform="translate(${tx},${ty}) scale(${sc || 1})"><path d="M 28,12 A 14,14 0 1,0 42,28 A 11,11 0 1,1 28,12 Z" fill="url(#wxMoon_${uid})"/><circle cx="16" cy="14" r="1.4" fill="#fef08a"/><circle cx="44" cy="13" r="1.7" fill="#fef08a"/></g>`;
  const cloud = (gId, tx, ty, sc, op) => `<g transform="translate(${tx || 0},${ty || 0}) scale(${sc || 1})" opacity="${op == null ? 1 : op}"><path d="M 17,42 H 47 A 9,9 0 0,0 49,24.3 A 12.5,12.5 0 0,0 25.2,20.5 A 9.5,9.5 0 0,0 11,29.5 A 7.5,7.5 0 0,0 17,42 Z" fill="url(#${gId}_${uid})"/></g>`;
  const drop = (x, y, len, w, g) => `<line x1="${x}" y1="${y}" x2="${(x - len * 0.35).toFixed(1)}" y2="${(y + len).toFixed(1)}" stroke="url(#${g || 'wxDL'}_${uid})" stroke-width="${w || 2.6}" stroke-linecap="round"/>`;
  const flake = (cx, cy, r) => {
    const rr = r || 3.6;
    return `<g stroke="#38bdf8" stroke-width="1.6" stroke-linecap="round"><line x1="${cx - rr}" y1="${cy}" x2="${cx + rr}" y2="${cy}"/><line x1="${(cx - rr * 0.5).toFixed(1)}" y1="${(cy - rr * 0.86).toFixed(1)}" x2="${(cx + rr * 0.5).toFixed(1)}" y2="${(cy + rr * 0.86).toFixed(1)}"/><line x1="${(cx + rr * 0.5).toFixed(1)}" y1="${(cy - rr * 0.86).toFixed(1)}" x2="${(cx - rr * 0.5).toFixed(1)}" y2="${(cy + rr * 0.86).toFixed(1)}"/></g>`;
  };
  const bolt = (tx, ty, sc) => `<g transform="translate(${tx || 0},${ty || 0}) scale(${sc || 1})"><polygon points="31,34 22,47 29,47 26,59 40,43 32,43 36,34" fill="url(#wxBt_${uid})"/></g>`;
  let body = '';
  switch (v) {
    case 'vedro_dan': body = sun(32, 32, 13.5); break;
    case 'vedro_noc': body = moon(2, 4, 1.15); break;
    case 'malo_oblacno_dan': body = sun(23, 23, 10.5) + cloud('wxCL', 4, 6, 0.95); break;
    case 'malo_oblacno_noc': body = moon(-5, -2, 0.95) + cloud('wxCL', 4, 6, 0.95); break;
    case 'umjereno_oblacno_dan': body = sun(21, 21, 9.5) + cloud('wxCM', 8, 1, 0.82, 0.85) + cloud('wxCL', 1, 6, 0.98); break;
    case 'umjereno_oblacno_noc': body = moon(-7, -4, 0.88) + cloud('wxCM', 8, 1, 0.82, 0.85) + cloud('wxCL', 1, 6, 0.98); break;
    case 'oblacno': body = cloud('wxCM', 8, -2, 0.88, 0.9) + cloud('wxCL', -2, 5, 1.0); break;
    case 'magla': body = cloud('wxCM', 0, -3, 0.95, 0.75) + '<g stroke="#94a3b8" stroke-width="2.8" stroke-linecap="round"><line x1="14" y1="45" x2="50" y2="45"/><line x1="18" y1="51" x2="46" y2="51"/><line x1="22" y1="57" x2="42" y2="57"/></g>'; break;
    case 'ledena_magla': body = cloud('wxCM', 0, -3, 0.95, 0.78) + '<g stroke="#06b6d4" stroke-width="2.6" stroke-linecap="round"><line x1="14" y1="45" x2="50" y2="45"/><line x1="18" y1="52" x2="46" y2="52"/></g>' + flake(32, 58, 3.2); break;
    case 'rosulja_slaba': body = cloud('wxCL', 0, -2, 0.98) + drop(26, 45, 5, 2.0) + drop(38, 46, 5, 2.0); break;
    case 'rosulja_srednja': body = cloud('wxCM', 0, -2, 0.98) + drop(22, 45, 5.5, 2.1) + drop(32, 47, 5.5, 2.1) + drop(42, 45, 5.5, 2.1); break;
    case 'rosulja_jaka': body = cloud('wxCM', 6, -5, 0.84, 0.85) + cloud('wxCM', -2, 0, 0.98) + drop(20, 45, 6, 2.2) + drop(28, 48, 6, 2.2) + drop(36, 45, 6, 2.2) + drop(44, 48, 6, 2.2); break;
    case 'kisa_slaba': body = cloud('wxCL', 0, -2, 0.98) + drop(26, 44, 8.5, 2.6, 'wxDL') + drop(38, 45, 8.5, 2.6, 'wxDL'); break;
    case 'kisa_srednja': body = cloud('wxCM', 6, -5, 0.84, 0.8) + cloud('wxCM', -2, 0, 0.98) + drop(21, 44, 10, 2.8, 'wxDH') + drop(32, 46, 10.5, 2.8, 'wxDH') + drop(43, 44, 10, 2.8, 'wxDH'); break;
    case 'kisa_jaka': body = cloud('wxCD', 7, -5, 0.86, 0.9) + cloud('wxCD', -2, 0, 1.0) + drop(18, 43, 13, 3.0, 'wxDH') + drop(25, 45, 13.5, 3.0, 'wxDH') + drop(32, 43, 13.5, 3.0, 'wxDH') + drop(39, 45, 13.5, 3.0, 'wxDH') + drop(46, 43, 13, 3.0, 'wxDH'); break;
    case 'pljusak_slab_dan': body = sun(20, 19, 9) + cloud('wxCL', 2, 1, 0.95) + drop(27, 45, 8.5, 2.6, 'wxDL') + drop(39, 46, 8.5, 2.6, 'wxDL'); break;
    case 'pljusak_slab_noc': body = moon(-7, -5, 0.85) + cloud('wxCL', 2, 1, 0.95) + drop(27, 45, 8.5, 2.6, 'wxDL') + drop(39, 46, 8.5, 2.6, 'wxDL'); break;
    case 'pljusak_srednji_dan': body = sun(20, 19, 9) + cloud('wxCM', 2, 1, 0.96) + drop(22, 44, 10, 2.8, 'wxDH') + drop(33, 46, 10.5, 2.8, 'wxDH') + drop(44, 44, 10, 2.8, 'wxDH'); break;
    case 'pljusak_srednji_noc': body = moon(-7, -5, 0.85) + cloud('wxCM', 2, 1, 0.96) + drop(22, 44, 10, 2.8, 'wxDH') + drop(33, 46, 10.5, 2.8, 'wxDH') + drop(44, 44, 10, 2.8, 'wxDH'); break;
    case 'pljusak_jak_dan': body = sun(19, 18, 8.5) + cloud('wxCD', 2, 1, 0.98) + drop(19, 44, 12.5, 3.0, 'wxDH') + drop(27, 46, 13, 3.0, 'wxDH') + drop(35, 44, 13, 3.0, 'wxDH') + drop(43, 46, 12.5, 3.0, 'wxDH'); break;
    case 'pljusak_jak_noc': body = moon(-7, -5, 0.85) + cloud('wxCD', 2, 1, 0.98) + drop(19, 44, 12.5, 3.0, 'wxDH') + drop(27, 46, 13, 3.0, 'wxDH') + drop(35, 44, 13, 3.0, 'wxDH') + drop(43, 46, 12.5, 3.0, 'wxDH'); break;
    case 'ledena_kisa_slaba': body = cloud('wxCM', 0, -2, 0.98) + drop(23, 44, 9, 2.6, 'wxDL') + flake(33, 50, 3.4) + drop(43, 44, 9, 2.6, 'wxDL'); break;
    case 'ledena_kisa_jaka': body = cloud('wxCD', 0, -2, 1.0) + drop(19, 44, 11, 2.8, 'wxDH') + flake(27, 51, 3.6) + drop(35, 44, 11, 2.8, 'wxDH') + flake(43, 51, 3.6); break;
    case 'snijeg_slab': body = cloud('wxCL', 0, -2, 0.98) + flake(25, 49, 3.5) + flake(39, 50, 3.5); break;
    case 'snijeg_srednji': body = cloud('wxCM', 0, -2, 0.98) + flake(21, 48, 3.6) + flake(32, 53, 3.8) + flake(43, 48, 3.6); break;
    case 'snijeg_jak': body = cloud('wxCD', 6, -5, 0.85, 0.88) + cloud('wxCM', -2, 0, 1.0) + flake(18, 47, 3.5) + flake(27, 54, 3.8) + flake(35, 47, 3.6) + flake(44, 54, 3.8); break;
    case 'grmljavina': body = cloud('wxCD', 6, -5, 0.85, 0.88) + cloud('wxCD', -2, 0, 0.98) + drop(20, 44, 9.5, 2.6, 'wxDH') + drop(44, 44, 9.5, 2.6, 'wxDH') + bolt(0, 0, 1); break;
    case 'nevrijeme_jako': body = cloud('wxCD', 7, -5, 0.86, 0.92) + cloud('wxCD', -2, 0, 1.0) + drop(18, 43, 12.5, 2.9, 'wxDH') + drop(25, 45, 12.5, 2.9, 'wxDH') + drop(42, 44, 12.5, 2.9, 'wxDH') + drop(48, 43, 12.5, 2.9, 'wxDH') + bolt(0, 0, 1.04); break;
    case 'nevrijeme_grad': body = cloud('wxCD', 7, -5, 0.86, 0.95) + cloud('wxCD', -2, 0, 1.0) + drop(18, 43, 11, 2.8, 'wxDH') + drop(45, 43, 11, 2.8, 'wxDH') + bolt(-4, 0, 1.0) + '<circle cx="23" cy="56" r="2.5" fill="#e0f2fe" stroke="#38bdf8" stroke-width="1"/><circle cx="38" cy="55" r="2.7" fill="#e0f2fe" stroke="#38bdf8" stroke-width="1"/><circle cx="44" cy="58" r="2.3" fill="#e0f2fe" stroke="#38bdf8" stroke-width="1"/>'; break;
  }
  return defs + body;
}

export function wxHeroIconSvg(code, dark, mm) {
  uiState.gWxIconUid++;
  return `<svg width="38" height="38" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">${wxIconInner(code, dark, mm, 'h' + uiState.gWxIconUid)}</svg>`;
}

export function wxBuildSeries(hourly, daily, offsetSec) {
  const now = new Date(Date.now() + (offsetSec || 0) * 1000);
  uiState.gWxSunMap = {};
  if (daily && Array.isArray(daily.time)) {
    daily.time.forEach((ds, i) => {
      const sr = wxFindDaily(daily, 'sunrise', i), ss = wxFindDaily(daily, 'sunset', i);
      if (sr && ss) uiState.gWxSunMap[ds] = { sunrise: wxParseTime(sr), sunset: wxParseTime(ss) };
    });
  }
  let curIdx = hourly.time.findIndex(t => wxParseTime(t) > now) - 1;
  if (curIdx < 0) curIdx = 0;
  const todayStr = hourly.time[curIdx]
    ? hourly.time[curIdx].split('T')[0]
    : `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`;
  let startIdx = hourly.time.findIndex(t => t.startsWith(todayStr));
  if (startIdx < 0) startIdx = curIdx;
  const totalHrs = 24 * 5;
  uiState.gWxNowIdx = Math.max(0, Math.min(totalHrs - 1, curIdx - startIdx));
  let validCount = 0;
  const rows = hourly.time.slice(startIdx, startIdx + totalHrs).map((t, i) => {
    const gi = startIdx + i;
    const parts = t.split('T');
    const datum = parts[0], vreme = parts[1] || '00:00';
    const satNum = parseInt(vreme.split(':')[0], 10) || 0;
    const itemDate = wxParseTime(t);
    const sunD = uiState.gWxSunMap[datum];
    const jeMrak = sunD ? (itemDate < sunD.sunrise || itemDate > sunD.sunset) : (satNum < 5 || satNum > 20);
    const agg = HikeMath.aggregateWeatherHour(hourly, gi, uiState.gWxModel);
    if (agg.hasData) validCount++;
    return {
      fullIso: t, datum, vreme, satNum, jeMrak,
      hasData: agg.hasData,
      temp: agg.temp !== null ? Math.round(agg.temp) : null,
      rawTemp: agg.temp,
      feels: agg.feels !== null ? agg.feels : agg.temp,
      pop: agg.pop,
      mm: agg.mm,
      vjetar: Math.round(agg.wind),
      udari: Math.round(agg.gusts),
      smjer: agg.windDir,
      pritisak: agg.pressure,
      oblacnost: agg.cloud !== null ? Math.min(100, Math.max(0, agg.cloud)) : wxEstCloud(agg.code),
      picto: agg.code
    };
  });
  return { rows, validCount };
}
