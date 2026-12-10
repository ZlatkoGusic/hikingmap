// ViaPeak — Offline Maps Interactive Topo Frame Download Flow (Nivo 4)
import {
  G_OFF_FRAME_MAX_TILES,
  G_OFF_VEC_CONC,
  offState,
  offAbortCtrls,
  offCallWakeLock,
  offFormatProgStatsHtml,
  offSyncBgPill,
  offClearAlpMemoryCaches
} from './state.js';
import {
  offLoadTopoRegions,
  offSaveTopoRegions,
  offAutoAlpFrameName,
  offFormatMb
} from './storage.js';
import {
  offRunAlpTopoPipeline
} from './pipeline.js';
import {
  offHubRender
} from './hub-ui.js';
import {
  offGetFrameBounds,
  offFrameRenderActRow,
  offFrameSync
} from './frame-ui.js';

export function offFramePause() {
  if (!offState.frameBusy) return;
  offState.frameMode = 'pause';
  offState.frameCancel = true;
  offState.cancel = true;
  offAbortCtrls(offState.frameCtrls);
  const msgEl = $('ofdProgMsg');
  if (msgEl) msgEl.textContent = 'Pauziram preuzimanje…';
}

export function offFrameCancelDl() {
  if (!offState.frameBusy) return;
  offState.frameMode = 'cancel';
  offState.frameCancel = true;
  offState.cancel = true;
  offAbortCtrls(offState.frameCtrls);
  const msgEl = $('ofdProgMsg');
  if (msgEl) msgEl.textContent = 'Otkazujem preuzimanje…';
}

export async function offGo() {
  if (offState.frameBusy) {
    offFramePause();
    return;
  }
  if (offState.activeDl) {
    const prog = $('gOffFrameProg');
    if (prog) prog.innerHTML = '<span style="color:#fcd34d">Drugo preuzimanje je već aktivno.</span>';
    return;
  }
  offFrameSync();
  const snap = offGetFrameBounds();
  const bbox = [snap.south, snap.west, snap.north, snap.east];
  const plan0 = globalThis.HikeMath.planAlpTopoCountryDownload({ id: 'frame', name: 'Okvir', bbox }, { preset: offState.framePreset });
  const prog = $('gOffFrameProg');
  if (!plan0) return;
  if (plan0.totalTiles > G_OFF_FRAME_MAX_TILES) {
    if (prog) prog.innerHTML = '<span style="color:#fca5a5">Previše pločica (' + nf(plan0.totalTiles) + ' > ' + nf(G_OFF_FRAME_MAX_TILES) + '). Uvećaj kartu (+) ili odaberi Z13/Z12.</span>';
    if (typeof gBeep === 'function') gBeep(false);
    return;
  }

  offState.frameBusy = true;
  offState.frameCancel = false;
  offState.frameMode = 'pause';
  offState.cancel = false;
  offState.throttleUntil = 0;
  offAbortCtrls(offState.frameCtrls);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  const typedName = ($('ofdNameIn') && $('ofdNameIn').value || '').trim();
  const regName = typedName || offAutoAlpFrameName(bbox, plan0.preset);
  offState.frameActiveRegId = 'alpframe_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
  offState.frameState = {
    name: regName,
    done: 0,
    total: plan0.totalTiles,
    pct: 0,
    cachedSkipped: 0,
    throttled: false,
    concurrency: G_OFF_VEC_CONC,
    tilesPerSec: 0,
    etaText: '',
    msg: 'Pripremam Alpsku Topo (' + nf(plan0.totalTiles) + ' pločica)…'
  };
  offCallWakeLock();
  offSyncBgPill();

  offFrameRenderActRow();
  if (prog) {
    prog.innerHTML = '<div id="ofdProgMsg">' + esc(offState.frameState.msg) + '</div>' +
      '<div class="ohProgStats" id="ofdProgStats"></div>' +
      '<div class="ohBar"><i id="ofdProgFill" style="width:0%"></i></div>';
  }

  let res = { plan: plan0, ver: offState.latestVer || 'live', done: 0, total: plan0.totalTiles, fail: 0, retries429: 0 };
  let completed = false;
  try {
    res = await offRunAlpTopoPipeline(bbox, plan0.preset, {
      id: offState.frameActiveRegId,
      name: regName,
      forceUpdate: false,
      ctrlSet: offState.frameCtrls,
      isCancelled: () => offState.frameCancel,
      onProgress: (st) => {
        const pct = st.total ? Math.min(100, Math.round((st.done / st.total) * 100)) : 100;
        const msgTxt = st.phase + ' · ' + nf(st.done) + '/' + nf(st.total) + ' (' + pct + '%)';
        if (offState.frameState) {
          offState.frameState.done = st.done;
          offState.frameState.total = st.total;
          offState.frameState.pct = pct;
          offState.frameState.cachedSkipped = st.cachedSkipped;
          offState.frameState.throttled = st.throttled;
          offState.frameState.concurrency = st.concurrency;
          offState.frameState.tilesPerSec = st.tilesPerSec;
          offState.frameState.etaText = st.etaText;
          offState.frameState.msg = msgTxt;
        }
        offSyncBgPill();
        const msgEl = $('ofdProgMsg'), statsEl = $('ofdProgStats'), fillEl = $('ofdProgFill');
        if (msgEl) msgEl.textContent = msgTxt;
        if (statsEl && offState.frameState) statsEl.innerHTML = offFormatProgStatsHtml(offState.frameState);
        if (fillEl) fillEl.style.width = pct + '%';
      }
    });

    const total = res.total || plan0.totalTiles;
    const missingCount = Math.max(0, Number(res.missingCount != null ? res.missingCount : (res.fail || 0)) || 0);
    completed = !offState.frameCancel && res.done >= total;

    if (completed || (offState.frameCancel && offState.frameMode === 'pause' && res.done >= 1)) {
      offState.frameDidDl = true;
      const regs = offLoadTopoRegions();
      regs.unshift({
        id: offState.frameActiveRegId,
        kind: 'alptopo',
        name: regName,
        preset: res.plan.preset,
        vecMinZ: res.plan.vecMinZ,
        vecMaxZ: res.plan.vecMaxZ,
        demMinZ: res.plan.demMinZ,
        demMaxZ: res.plan.demMaxZ,
        demHalo: res.plan.demHalo,
        version: res.ver,
        bounds: bbox,
        widthKm: snap.widthKm,
        heightKm: snap.heightKm,
        tileCount: total,
        done: res.done,
        total,
        missingCount,
        missingVec: Number(res.missingVec) || 0,
        missingDem: Number(res.missingDem) || 0,
        partial: !completed,
        estMb: res.plan.estMb,
        createdAt: Date.now()
      });
      offSaveTopoRegions(regs);
      if (completed && $('ofdNameIn')) $('ofdNameIn').value = '';
    }

    if (prog) {
      if (completed && missingCount === 0) {
        prog.innerHTML = '<b>✓ Gotovo</b> – ' + nf(total) + ' Alpska Topo pločica spremljeno (≈ ' + offFormatMb(res.plan.estMb) + ' MB).';
      } else if (completed && missingCount > 0) {
        prog.innerHTML = '<span style="color:#fcd34d">⚠ Sačuvano, ali fali ' + nf(missingCount) + ' pločica nakon 3 pokušaja — otvori "Mape" i klikni <b>Dopuni nedostajuće</b>.</span>';
      } else if (offState.frameCancel && offState.frameMode === 'pause' && res.done >= 1) {
        const pct = total ? Math.min(99, Math.round((res.done / total) * 100)) : 0;
        prog.innerHTML = '<span style="color:#fcd34d">⏸ Pauzirano (' + pct + '%) — možeš nastaviti iz liste mapa.</span>';
      } else {
        prog.innerHTML = '<span style="color:#fca5a5">Otkazano.</span>';
      }
    }
  } finally {
    offAbortCtrls(offState.frameCtrls);
    offClearAlpMemoryCaches();
    offState.frameBusy = false;
    offState.frameActiveRegId = null;
    offState.frameState = null;
    offCallWakeLock();
    offSyncBgPill();
    offFrameRenderActRow();
    if (offState.hubOn) offHubRender();
    if (typeof gBeep === 'function') gBeep(completed);
  }
}
