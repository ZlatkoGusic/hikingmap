// ViaPeak — Core Elevation Fetch & Profile Canvas Renderer (Level 1: imports only ./state.js, 0 top-level side effects)
import { coreState, $, fmtD } from './state.js';

const SAFE_ELEV_TIMEOUT_MS = 2500;

async function getElev(pts) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  if (!Array.isArray(pts) || !pts.length) return null;
  const out = [];
  for (let i = 0; i < pts.length; i += 100) {
    const c = pts.slice(i, i + 100);
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const tm = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, SAFE_ELEV_TIMEOUT_MS) : null;
    try {
      const r = await fetch(
        'https://api.open-meteo.com/v1/elevation?latitude=' + c.map(p => p.lat.toFixed(5)).join(',') + '&longitude=' + c.map(p => p.lng.toFixed(5)).join(','),
        ctrl ? { signal: ctrl.signal } : undefined
      );
      if (!r.ok) throw 0;
      const j = await r.json();
      if (!j || !Array.isArray(j.elevation)) throw 0;
      out.push(...j.elevation);
    } finally {
      if (tm != null) clearTimeout(tm);
    }
  }
  return out;
}

export const safeElev = p => getElev(p).catch(() => null);

export function drawProfile(el, totalDistM = null) {
  const model = HikeMath.computeElevationProfile(el);
  if (!model) { coreState.lastProfData = null; coreState.prof.style.display = 'none'; return; }
  coreState.lastProfData = { el: model.values, totalDistM: totalDistM != null && isFinite(totalDistM) && totalDistM > 0 ? totalDistM : null };
  $('ip').style.display = 'block';
  $('ip').classList.toggle('route-dock', !!coreState.info.querySelector('.rtDock'));
  coreState.prof.style.display = 'block';
  const rect = coreState.prof.getBoundingClientRect();
  const dpr = Math.min((typeof devicePixelRatio !== 'undefined' && devicePixelRatio) || 1, 3);
  const w = Math.max(160, Math.round(rect.width || coreState.prof.clientWidth || 240));
  const h = Math.max(72, Math.round(rect.height || coreState.prof.clientHeight || 82));
  coreState.prof.width = Math.round(w * dpr);
  coreState.prof.height = Math.round(h * dpr);
  const g = coreState.prof.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);

  const isDay = (document.body.dataset.theme || 'day') === 'day';

  // Background panel
  g.clearRect(0, 0, w, h);
  g.fillStyle = isDay ? '#f1f5f9' : 'rgba(255,255,255,.045)';
  g.fillRect(0, 0, w, h);

  // Dedicated left Y-axis gutter so elevation numbers NEVER overlap the curve
  const hasDist = coreState.lastProfData.totalDistM != null;
  const padL = 48, padR = 8, padT = 10, padB = hasDist ? 18 : 10;
  const pw = Math.max(40, w - padL - padR);
  const ph = Math.max(24, h - padT - padB);

  // Subtle horizontal reference gridlines (max, mid, min)
  g.save();
  g.strokeStyle = isDay ? 'rgba(15,23,42,.13)' : 'rgba(255,255,255,.12)';
  g.lineWidth = 1;
  g.setLineDash([3, 3]);
  const gridYs = [padT, padT + ph / 2, padT + ph];
  for (const gy of gridYs) {
    g.beginPath(); g.moveTo(padL, Math.round(gy) + 0.5); g.lineTo(padL + pw, Math.round(gy) + 0.5); g.stroke();
  }
  g.restore();

  // Left Y-axis crisp right-aligned labels
  g.fillStyle = isDay ? '#1e293b' : '#cfd8d3';
  g.font = '600 10px ui-monospace, Menlo, system-ui';
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  g.fillText(Math.round(model.yMax) + ' m', padL - 5, padT + 1);
  g.fillStyle = isDay ? '#64748b' : '#8b9690';
  g.fillText(Math.round(model.yMid) + ' m', padL - 5, padT + ph / 2);
  g.fillStyle = isDay ? '#1e293b' : '#cfd8d3';
  g.fillText(Math.round(model.yMin) + ' m', padL - 5, padT + ph - 1);

  // Elevation area fill with vertical gradient
  const pts = model.points.map(pt => ({
    x: padL + pt.xNorm * pw,
    y: padT + (1 - pt.yNorm) * ph
  }));
  const grad = g.createLinearGradient(0, padT, 0, padT + ph);
  grad.addColorStop(0, isDay ? 'rgba(234,88,12,.36)' : 'rgba(240,98,43,.42)');
  grad.addColorStop(1, isDay ? 'rgba(234,88,12,.04)' : 'rgba(240,98,43,.04)');
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.lineTo(pts[pts.length - 1].x, padT + ph);
  g.lineTo(pts[0].x, padT + ph);
  g.closePath();
  g.fillStyle = grad;
  g.fill();

  // Crisp elevation curve
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.strokeStyle = isDay ? '#ea580c' : '#f0622b';
  g.lineWidth = 2.2;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.stroke();

  // Peak highlight dot
  const pk = pts[model.maxIdx];
  if (pk) {
    g.beginPath(); g.arc(pk.x, pk.y, 3.2, 0, Math.PI * 2);
    g.fillStyle = isDay ? '#ea580c' : '#f0622b'; g.fill();
    g.lineWidth = 1.4; g.strokeStyle = '#ffffff'; g.stroke();
  }

  // Bottom distance axis labels (0 ... total distance)
  if (hasDist) {
    g.fillStyle = isDay ? '#475569' : '#9aa6a0';
    g.font = '600 9.5px ui-monospace, Menlo, system-ui';
    g.textBaseline = 'bottom';
    g.textAlign = 'left';
    g.fillText('0', padL, h - 2);
    g.textAlign = 'right';
    g.fillText(fmtD(coreState.lastProfData.totalDistM), padL + pw, h - 2);
  }
}
