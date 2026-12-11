// ViaPeak — 5-Day Meteogram SVG Layer Drawers (Level 2, uses ./state.js and ./weather-icons.js)
import { uiState, WX_DAYS_FULL } from './state.js';
import {
  wxShiftDate,
  wxParseTime,
  wxIsSnow,
  wxTempColor,
  wxSmoothPath,
  wxIconInner
} from './weather-icons.js';

export function wxDrawNightAndWindBands(bg, ns, startDatum, metrics, palette) {
  const { DAYS, DAY_W, Y_HDR, Y_BASE, Y_WIND_BOT, BASE_Y, TOT_W } = metrics;
  const { colNight, colNightOp, colWindBg } = palette;

  for (let d = 0; d < DAYS; d++) {
    const ds = wxShiftDate(startDatum, d), sInfo = uiState.gWxSunMap[ds], xOff = d * DAY_W;
    const d0 = wxParseTime(`${ds}T00:00`), d1 = wxParseTime(`${ds}T23:59`);
    const xDay = t => xOff + Math.min(1, Math.max(0, (t - d0) / (d1 - d0))) * DAY_W;
    if (sInfo) {
      if (sInfo.sunrise > d0) {
        const w = Math.max(0, xDay(sInfo.sunrise) - xOff);
        const r = document.createElementNS(ns, 'rect');
        r.setAttribute('x', xOff.toFixed(1)); r.setAttribute('y', Y_HDR.toFixed(1));
        r.setAttribute('width', w.toFixed(1)); r.setAttribute('height', (BASE_Y - Y_HDR).toFixed(1));
        r.setAttribute('fill', colNight); r.setAttribute('opacity', colNightOp);
        bg.appendChild(r);
      }
      if (sInfo.sunset < d1) {
        const xv = xDay(sInfo.sunset), w = Math.max(0, (xOff + DAY_W) - xv);
        const r = document.createElementNS(ns, 'rect');
        r.setAttribute('x', xv.toFixed(1)); r.setAttribute('y', Y_HDR.toFixed(1));
        r.setAttribute('width', w.toFixed(1)); r.setAttribute('height', (BASE_Y - Y_HDR).toFixed(1));
        r.setAttribute('fill', colNight); r.setAttribute('opacity', colNightOp);
        bg.appendChild(r);
      }
    }
  }

  const wb = document.createElementNS(ns, 'rect');
  wb.setAttribute('x', '0'); wb.setAttribute('y', Y_BASE.toFixed(1));
  wb.setAttribute('width', TOT_W.toFixed(1)); wb.setAttribute('height', (Y_WIND_BOT - Y_BASE).toFixed(1));
  wb.setAttribute('fill', colWindBg); wb.setAttribute('opacity', '0.94');
  bg.appendChild(wb);
}

export function wxDrawTempAndCloudLayers(bg, ns, samples, yTemp, metrics, palette) {
  const { Y_BASE, TOT_W } = metrics;
  const { isDay, colTempStroke, colLine, colSub } = palette;

  samples.forEach(u => {
    u.yT = yTemp(u.temp);
    if (uiState.gWxData[u.idx]) {
      uiState.gWxData[u.idx].svgX = u.x;
      uiState.gWxData[u.idx].svgYTemp = u.yT;
    }
  });

  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i], b = samples[i + 1];
    const poly = document.createElementNS(ns, 'polygon');
    poly.setAttribute('points', `${a.x.toFixed(1)},${Y_BASE.toFixed(1)} ${a.x.toFixed(1)},${a.yT.toFixed(1)} ${b.x.toFixed(1)},${b.yT.toFixed(1)} ${b.x.toFixed(1)},${Y_BASE.toFixed(1)}`);
    poly.setAttribute('fill', wxTempColor((a.temp + b.temp) / 2));
    poly.setAttribute('opacity', isDay ? '0.28' : '0.42');
    bg.appendChild(poly);
  }

  const tPath = document.createElementNS(ns, 'path');
  tPath.setAttribute('d', wxSmoothPath(samples.map(u => ({ x: u.x, y: u.yT }))));
  tPath.setAttribute('fill', 'none'); tPath.setAttribute('stroke', colTempStroke);
  tPath.setAttribute('stroke-width', '2.2'); tPath.setAttribute('opacity', '0.92');
  bg.appendChild(tPath);

  [168, 184, 200, 216].forEach((gy, i) => {
    const gl = document.createElementNS(ns, 'line');
    gl.setAttribute('x1', '0'); gl.setAttribute('y1', gy.toFixed(1));
    gl.setAttribute('x2', TOT_W.toFixed(1)); gl.setAttribute('y2', gy.toFixed(1));
    gl.setAttribute('stroke', colLine); gl.setAttribute('stroke-width', '0.7');
    gl.setAttribute('stroke-dasharray', '3,3'); gl.setAttribute('opacity', '0.55');
    bg.appendChild(gl);

    const vl = document.createElementNS(ns, 'text');
    vl.setAttribute('x', '4'); vl.setAttribute('y', (gy - 2).toFixed(1));
    vl.setAttribute('font-size', '7.5'); vl.setAttribute('font-weight', '600');
    vl.setAttribute('fill', colSub); vl.setAttribute('opacity', '0.78');
    vl.textContent = ['9km', '5km', '3km', '1km'][i];
    bg.appendChild(vl);
  });

  const yCldMid = 183;
  const addCld = (thr, f, col, op) => {
    const top = [], bot = [];
    samples.forEach(u => {
      const act = Math.max(0, u.oblacnost - thr) / (100 - thr);
      const hh = act * 23 * f;
      top.push({ x: u.x, y: yCldMid - hh });
      bot.unshift({ x: u.x, y: yCldMid + hh * 0.85 });
    });
    const poly = document.createElementNS(ns, 'polygon');
    poly.setAttribute('points', top.concat(bot).map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '));
    poly.setAttribute('fill', col); poly.setAttribute('opacity', op);
    bg.appendChild(poly);
  };
  addCld(12, 1.0, '#64748b', '0.25');
  addCld(38, 0.72, '#475569', '0.35');
  addCld(65, 0.45, '#334155', '0.50');
}

export function wxDrawPrecipAndPressure(bg, ns, samples, yPress, metrics, palette) {
  const { Y_HDR, Y_BASE, Y_WIND_BOT, BASE_Y, TOT_W } = metrics;
  const { colPress, colSnowTxt, colRainTxt, colHalo, colLine } = palette;

  const pPath = document.createElementNS(ns, 'path');
  pPath.setAttribute('d', wxSmoothPath(samples.map(u => ({ x: u.x, y: yPress(u.pritisak) }))));
  pPath.setAttribute('fill', 'none'); pPath.setAttribute('stroke', colPress);
  pPath.setAttribute('stroke-width', '1.2'); pPath.setAttribute('opacity', '0.85');
  bg.appendChild(pPath);

  samples.forEach(u => {
    const hasP = u.mm >= 0.1 || (u.pop >= 55 && u.oblacnost >= 35);
    u.barH = 0;
    if (hasP) {
      const eff = u.mm >= 0.1 ? u.mm : ((u.pop - 50) / 50) * 0.6;
      const h = Math.min(30, Math.max(4, eff * 7 + (u.pop / 100) * 6));
      u.barH = h;
      const r = document.createElementNS(ns, 'rect');
      r.setAttribute('x', (u.x - 2.2).toFixed(1)); r.setAttribute('y', (BASE_Y - h).toFixed(1));
      r.setAttribute('width', '4.4'); r.setAttribute('height', h.toFixed(1)); r.setAttribute('rx', '1');
      r.setAttribute('fill', wxIsSnow(u.code) ? '#06b6d4' : '#2563eb'); r.setAttribute('opacity', '0.92');
      bg.appendChild(r);
    }
  });

  let lastMmIdx = -10;
  samples.forEach((u, idx) => {
    if (u.mm >= 0.2 && idx - lastMmIdx >= 4) {
      const pm = idx > 0 ? samples[idx - 1].mm : 0;
      const nm = idx < samples.length - 1 ? samples[idx + 1].mm : 0;
      if (u.mm >= pm && u.mm >= nm) {
        let mh = u.barH || 0;
        for (let k = Math.max(0, idx - 1); k <= Math.min(samples.length - 1, idx + 1); k++) {
          if ((samples[k].barH || 0) > mh) mh = samples[k].barH;
        }
        const tx = document.createElementNS(ns, 'text');
        tx.setAttribute('x', u.x.toFixed(1)); tx.setAttribute('y', (BASE_Y - mh - 4).toFixed(1));
        tx.setAttribute('text-anchor', 'middle'); tx.setAttribute('font-size', '7.5'); tx.setAttribute('font-weight', '800');
        tx.setAttribute('fill', wxIsSnow(u.code) ? colSnowTxt : colRainTxt);
        tx.setAttribute('stroke', colHalo); tx.setAttribute('stroke-width', '2.5'); tx.setAttribute('paint-order', 'stroke');
        tx.textContent = `${u.mm.toFixed(1)}mm`;
        bg.appendChild(tx);
        lastMmIdx = idx;
      }
    }
  });

  [Y_HDR, Y_BASE, Y_WIND_BOT].forEach(yL => {
    const hl = document.createElementNS(ns, 'line');
    hl.setAttribute('x1', '0'); hl.setAttribute('y1', yL.toFixed(1));
    hl.setAttribute('x2', TOT_W.toFixed(1)); hl.setAttribute('y2', yL.toFixed(1));
    hl.setAttribute('stroke', colLine); hl.setAttribute('stroke-width', '1');
    bg.appendChild(hl);
  });
}

export function wxDrawDayColumnsAndNow(bg, ns, startDatum, samples, yPress, startAll, endAll, spanAll, metrics, palette) {
  const { DAYS, DAY_W, Y_BASE, Y_WIND_BOT, Y_CLD_TOP, BASE_Y, TOT_W } = metrics;
  const { colLine, colMain, colSub, colPress, colHalo } = palette;
  const COLS = [1, 4, 7, 10, 13, 16, 19, 22];

  for (let d = 0; d < DAYS; d++) {
    const ds = wxShiftDate(startDatum, d), sInfo = uiState.gWxSunMap[ds], xOff = d * DAY_W;
    if (d > 0) {
      const sep = document.createElementNS(ns, 'line');
      sep.setAttribute('x1', xOff.toFixed(1)); sep.setAttribute('y1', '0');
      sep.setAttribute('x2', xOff.toFixed(1)); sep.setAttribute('y2', BASE_Y.toFixed(1));
      sep.setAttribute('stroke', colLine); sep.setAttribute('stroke-width', '1.3');
      bg.appendChild(sep);
    }

    const [gN, mN, dN] = ds.split('-').map(Number);
    const txtDay = `${WX_DAYS_FULL[new Date(gN, mN - 1, dN).getDay()]} ${dN}`;
    const dl = document.createElementNS(ns, 'text');
    dl.setAttribute('x', (xOff + 10).toFixed(1)); dl.setAttribute('y', '15');
    dl.setAttribute('text-anchor', 'start'); dl.setAttribute('font-size', '11'); dl.setAttribute('font-weight', '800');
    dl.setAttribute('fill', colMain); dl.textContent = txtDay;
    bg.appendChild(dl);

    const daySamples = samples.filter(u => u.iso.startsWith(ds));
    const maxPop = daySamples.length ? Math.max(...daySamples.map(u => u.pop)) : 0;
    const dotC = maxPop >= 60 ? '#3b82f6' : (maxPop >= 30 ? '#eab308' : '#22c55e');
    const cDot = document.createElementNS(ns, 'circle');
    cDot.setAttribute('cx', (xOff + 16 + txtDay.length * 6.2).toFixed(1)); cDot.setAttribute('cy', '11');
    cDot.setAttribute('r', '3.5'); cDot.setAttribute('fill', dotC);
    bg.appendChild(cDot);

    const noon = daySamples.find(u => u.t.getUTCHours() === 13) || daySamples[Math.floor(daySamples.length / 2)];
    if (noon) {
      const pIdx = samples.indexOf(noon);
      let mh = 0;
      for (let k = Math.max(0, pIdx - 2); k <= Math.min(samples.length - 1, pIdx + 2); k++) {
        if ((samples[k].barH || 0) > mh) mh = samples[k].barH;
      }
      const yp = Math.min(yPress(noon.pritisak) - 5, BASE_Y - mh - 14);
      const pt = document.createElementNS(ns, 'text');
      pt.setAttribute('x', noon.x.toFixed(1)); pt.setAttribute('y', Math.max(Y_CLD_TOP + 11, yp).toFixed(1));
      pt.setAttribute('text-anchor', 'middle'); pt.setAttribute('font-size', '8'); pt.setAttribute('font-weight', '700');
      pt.setAttribute('fill', colPress); pt.setAttribute('stroke', colHalo); pt.setAttribute('stroke-width', '2.5');
      pt.setAttribute('paint-order', 'stroke');
      pt.textContent = `${Math.round(noon.pritisak)}hPa`;
      bg.appendChild(pt);
    }

    COLS.forEach(hr => {
      const iso = `${ds}T${String(hr).padStart(2, '0')}:00`;
      const u = samples.find(it => it.iso === iso);
      if (!u) return;

      const ht = document.createElementNS(ns, 'text');
      ht.setAttribute('x', u.x.toFixed(1)); ht.setAttribute('y', '34');
      ht.setAttribute('text-anchor', 'middle'); ht.setAttribute('font-size', '9.5'); ht.setAttribute('font-weight', '700');
      ht.setAttribute('fill', colSub); ht.textContent = String(hr);
      bg.appendChild(ht);

      const darkHr = sInfo ? (u.t < sInfo.sunrise || u.t > sInfo.sunset) : (hr < 6 || hr >= 20);
      uiState.gWxIconUid++;
      const ig = document.createElementNS(ns, 'g');
      const sz = 26, sc = sz / 64;
      ig.setAttribute('transform', `translate(${(u.x - sz / 2).toFixed(1)}, 36) scale(${sc.toFixed(4)})`);
      ig.innerHTML = wxIconInner(u.code, darkHr, u.mm, `c${uiState.gWxIconUid}`);
      bg.appendChild(ig);

      const tt = document.createElementNS(ns, 'text');
      tt.setAttribute('x', u.x.toFixed(1)); tt.setAttribute('y', '106');
      tt.setAttribute('text-anchor', 'middle'); tt.setAttribute('font-size', '11'); tt.setAttribute('font-weight', '800');
      tt.setAttribute('fill', colMain); tt.textContent = `${Math.round(u.temp)}°`;
      bg.appendChild(tt);

      const ft = document.createElementNS(ns, 'text');
      ft.setAttribute('x', u.x.toFixed(1)); ft.setAttribute('y', '118');
      ft.setAttribute('text-anchor', 'middle'); ft.setAttribute('font-size', '8.2'); ft.setAttribute('font-weight', '600');
      ft.setAttribute('fill', colSub); ft.textContent = `${Math.round(u.feels)}°`;
      bg.appendChild(ft);

      if (u.vjetar >= 12 || u.udari >= 40) {
        const wbg = document.createElementNS(ns, 'rect');
        wbg.setAttribute('x', (u.x - 16).toFixed(1)); wbg.setAttribute('y', (Y_BASE + 1).toFixed(1));
        wbg.setAttribute('width', '32'); wbg.setAttribute('height', (Y_WIND_BOT - Y_BASE - 2).toFixed(1));
        wbg.setAttribute('fill', u.udari >= 48 ? '#f59e0b' : '#38bdf8'); wbg.setAttribute('opacity', '0.22');
        bg.appendChild(wbg);
      }

      const rot = (u.smjer + 180) % 360;
      const ag = document.createElementNS(ns, 'g');
      ag.setAttribute('transform', `translate(${(u.x - 9.5).toFixed(1)}, 133) rotate(${rot.toFixed(0)})`);
      const ap = document.createElementNS(ns, 'path');
      ap.setAttribute('d', 'M 0,-4.2 L 3.0,3.5 L 0,1.6 L -3.0,3.5 Z');
      ap.setAttribute('fill', 'none'); ap.setAttribute('stroke', colSub); ap.setAttribute('stroke-width', '1.2');
      ag.appendChild(ap); bg.appendChild(ag);

      const ws = document.createElementNS(ns, 'text');
      ws.setAttribute('x', (u.x + 5).toFixed(1)); ws.setAttribute('y', '136');
      ws.setAttribute('text-anchor', 'middle'); ws.setAttribute('font-size', '9.5'); ws.setAttribute('font-weight', '800');
      ws.setAttribute('fill', colMain); ws.textContent = String(u.vjetar);
      bg.appendChild(ws);

      const wg = document.createElementNS(ns, 'text');
      wg.setAttribute('x', u.x.toFixed(1)); wg.setAttribute('y', '148');
      wg.setAttribute('text-anchor', 'middle'); wg.setAttribute('font-size', '8');
      wg.setAttribute('font-weight', u.udari >= 48 ? '800' : '600');
      wg.setAttribute('fill', u.udari >= 65 ? '#ef4444' : (u.udari >= 48 ? '#f59e0b' : colSub));
      wg.textContent = String(Math.max(u.vjetar, u.udari));
      bg.appendChild(wg);
    });
  }

  const realNow = new Date(Date.now() + (uiState.gWxRaw.offsetSec || 0) * 1000);
  if (realNow >= startAll && realNow <= endAll) {
    const xNow = ((realNow - startAll) / spanAll) * TOT_W;
    const nl = document.createElementNS(ns, 'line');
    nl.setAttribute('x1', xNow.toFixed(1)); nl.setAttribute('y1', '0');
    nl.setAttribute('x2', xNow.toFixed(1)); nl.setAttribute('y2', BASE_Y.toFixed(1));
    nl.setAttribute('stroke', '#ef4444'); nl.setAttribute('stroke-width', '1.5');
    nl.setAttribute('stroke-dasharray', '4,3'); nl.setAttribute('opacity', '0.88');
    bg.appendChild(nl);
  }
}
