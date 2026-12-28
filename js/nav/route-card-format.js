// ViaPeak — Ruta do formatting, icons, profile analysis & Return Zone snapshot helpers (Level 1)

export const RT_ICO = {
  trail: '<svg class="vp-rt-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19l5-8 4 5 3-4 4 7H4z"/><path d="M9 11l3-6 4 7"/></svg>',
  foot: '<svg class="vp-rt-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="13" cy="5" r="2"/><path d="M10 21l2-6-2-3 2-3 3 2 2 3M9 12l-2 4M14 15l2 6"/></svg>',
  car: '<svg class="vp-rt-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 14l2-5h10l2 5"/><rect x="4" y="14" width="16" height="5" rx="1.5"/><circle cx="7.5" cy="19" r="1.2"/><circle cx="16.5" cy="19" r="1.2"/></svg>',
  play: '<svg class="vp-rt-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5l12 7-12 7V5z" fill="currentColor" stroke="none"/></svg>',
  returnZone: '<svg class="vp-rt-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18h18"/><path d="M5 18 10 10.5 14 15 16.5 12 20 18"/><path d="M15.5 6.5a3 3 0 1 0-4.2 2.7"/><path d="M6.5 7.5H11a3 3 0 0 1 0 6H9.5"/><polyline points="8.5 5 6 7.5 8.5 10"/></svg>',
  chevDown: '<svg class="vp-rt-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
  chevUp: '<svg class="vp-rt-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>'
};

export const PROFILE_TABS = [
  { id: 'trail', label: 'Staza' },
  { id: 'foot', label: 'Pješke' },
  { id: 'car', label: 'Auto' }
];

export const PROFILE_TABS_EN = [
  { id: 'trail', label: 'Trail' },
  { id: 'foot', label: 'Walk' },
  { id: 'car', label: 'Drive' }
];

export const escHtml = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function formatRouteCompactDist(d) {
  const n = Number(d);
  if (!Number.isFinite(n) || n < 0) return '0 m';
  return n >= 1000 ? (n / 1000).toFixed(1) + ' km' : Math.round(n) + ' m';
}

export function formatRouteElevDelta(val, isDescent = false) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n) || n <= 0) return '0 m';
  return (isDescent ? '\u2212' : '+') + n + ' m';
}

export function formatRouteAltCompactMeta(al, pf) {
  const distStr = formatRouteCompactDist(al && al.d);
  if (pf === 'car') {
    const hm = globalThis.HikeMath;
    const rawMs = al && Number.isFinite(Number(al.ms)) && Number(al.ms) > 0
      ? Number(al.ms)
      : (al && Number.isFinite(Number(al.durSec)) && Number(al.durSec) > 0 ? Number(al.durSec) * 1000 : NaN);
    const fmt = hm && typeof hm.formatCompactRoutePillDuration === 'function'
      ? hm.formatCompactRoutePillDuration
      : (hm && typeof hm.fmtDurationShort === 'function' ? hm.fmtDurationShort : null);
    const dur = Number.isFinite(rawMs) && rawMs > 0 && fmt ? fmt(rawMs) : '';
    return dur ? distStr + ' · ' + dur : distStr;
  }
  const up = al && al.up != null && Number.isFinite(Number(al.up)) ? Math.round(Number(al.up)) : 0;
  return up > 0 ? distStr + ' · +' + up + 'm' : distStr;
}

export function formatRouteMetricsSummary({ distM, durMs, upM, dnM, brgText, directDistM, pf, lang = 'bs' }) {
  const hm = globalThis.HikeMath;
  const items = [{ cls: 'vp-rt-m vp-rt-m-dist', text: formatRouteCompactDist(distM) }];
  if (Number.isFinite(Number(durMs)) && Number(durMs) > 0 && hm && typeof hm.fmtDurationShort === 'function') {
    items.push({ cls: 'vp-rt-m', text: '~' + hm.fmtDurationShort(Number(durMs)) });
  }
  if (pf !== 'car' && upM != null && Number.isFinite(Number(upM))) {
    items.push({ cls: 'vp-rt-m vp-rt-m-up', text: formatRouteElevDelta(upM, false) });
    if (dnM != null && Number.isFinite(Number(dnM))) items.push({ cls: 'vp-rt-m vp-rt-m-dn', text: formatRouteElevDelta(dnM, true) });
  } else if (pf === 'car' && Number.isFinite(Number(directDistM)) && Number(directDistM) > 0) {
    items.push({ cls: 'vp-rt-m', text: (lang === 'en' ? 'Direct ' : 'Zračno ') + formatRouteCompactDist(directDistM) });
  }
  if (brgText) items.push({ cls: 'vp-rt-m vp-rt-m-brg', text: String(brgText) });
  return items;
}

export function buildRouteToProfileAnalysis(pts, totalDistM = null) {
  const hm = globalThis.HikeMath;
  if (!hm || typeof hm.sampleRoutePlanPoints !== 'function' || typeof hm.analyzePlannedRoute !== 'function') return null;
  if (!Array.isArray(pts) || pts.length < 2) return null;
  const flat = [];
  let cumM = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (!p || !Number.isFinite(Number(p.lat)) || !Number.isFinite(Number(p.lng))) continue;
    const lat = Number(p.lat), lng = Number(p.lng);
    if (flat.length > 0) {
      const prev = flat[flat.length - 1];
      const stepM = typeof hm.haversineApproxM === 'function'
        ? Number(hm.haversineApproxM(prev.lat, prev.lng, lat, lng))
        : (typeof globalThis.dist === 'function' ? Number(globalThis.dist(prev, { lat, lng })) : 0);
      if (Number.isFinite(stepM) && stepM > 0) cumM += stepM;
    }
    const rawAlt = p.alt;
    const eleM = (rawAlt != null && rawAlt !== '' && Number.isFinite(Number(rawAlt))) ? Number(rawAlt) : null;
    flat.push({ lat, lng, eleM, distM: cumM, mode: 'trail' });
  }
  if (flat.length < 2) return null;
  if (cumM <= 0 && Number.isFinite(Number(totalDistM)) && Number(totalDistM) > 0) {
    for (let i = 0; i < flat.length; i++) flat[i].distM = (i / (flat.length - 1)) * Number(totalDistM);
  }
  const samples = hm.sampleRoutePlanPoints(flat, { minSamples: 48, maxSamples: 96 });
  if (!samples || samples.length < 2) return null;
  const analysis = hm.analyzePlannedRoute(samples, { paceId: 'std' });
  return analysis && analysis.hasDem && analysis.samples && analysis.samples.length >= 2 ? analysis : null;
}

export function buildModeSegmentHtml(activePf, lang = 'bs') {
  const tabs = lang === 'en' ? PROFILE_TABS_EN : PROFILE_TABS;
  const aria = lang === 'en' ? 'Movement mode' : 'Način kretanja';
  return '<div class="vp-rt-seg-group" role="radiogroup" aria-label="' + aria + '">' +
    tabs.map(t => {
      const on = t.id === activePf;
      return '<button type="button" class="vp-rt-seg' + (on ? ' is-active' : '') + '" role="radio" aria-checked="' + (on ? 'true' : 'false') + '" data-rt-act="prof" data-rt-prof="' + t.id + '" data-rt-focus="prof-' + t.id + '">' + t.label + '</button>';
    }).join('') + '</div>';
}

export function buildRouteToRzSnap(rSegs, rPts, pf) {
  if (pf === 'car' || !Array.isArray(rSegs) || !rSegs.length) return null;
  return { kind: 'route-to', prof: pf, rSegs, rPts };
}

export function formatCarUnpavedNotice(unpavedM, unpavedHint, lang = 'bs') {
  const m = Math.max(0, Math.round(Number(unpavedM) || 0));
  if (m >= 150) return (lang === 'en' ? 'Unpaved · ' : 'Makadam · ') + formatRouteCompactDist(m);
  if (unpavedHint) return lang === 'en' ? 'Approach may include unpaved road' : 'Prilaz može imati makadam';
  return '';
}
