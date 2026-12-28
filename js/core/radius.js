// ViaPeak — Core Radius: kontroler radijus alata, panela i slušaoca (Nivo 3)
import { coreState, $, dist, bearing, brg, fmtD } from './state.js';
import { dot, label } from './map-init.js';
import { startWatch } from './gps.js';
import { t } from './i18n.js';
import {
  getProtractorEl,
  syncProtractorBearing,
  updateProtractorHeading,
  removeProtractorMarker,
  redrawRadiusProtractor,
  syncRadiusGeoJson
} from './protractor.js';

let gRadPanelOpen = false;
let gRadPanelOpenedAt = 0;
let gRadHistoryPushed = false;
let gRadIgnorePopstateCount = 0;

export function isRadiusPanelOpen() {
  const ipEl = $('ip');
  return !!(gRadPanelOpen && ipEl && ipEl.style.display !== 'none' && coreState.info.querySelector('.radPanel'));
}

function pushRadiusPanelHistory() {
  if (gRadHistoryPushed) return;
  try {
    const prev = (history.state && typeof history.state === 'object') ? history.state : {};
    history.pushState({ ...prev, hikeRadPanel: true }, '');
    gRadHistoryPushed = true;
  } catch (e) {}
}

export function closeRadiusPanel(opts = {}) {
  const trigger = opts && opts.fromPopstate ? 'popstate' : ((opts && opts.trigger) || 'outside');
  const act = HikeMath.resolveRadiusPanelDismissAction({ trigger });
  const wasOpen = isRadiusPanelOpen() || gRadPanelOpen;
  gRadPanelOpen = false;
  if (coreState.info.querySelector('.radPanel')) {
    coreState.info.innerHTML = '';
    $('ip').classList.remove('rad-panel');
  }
  if (act.popHistory && gRadHistoryPushed) {
    gRadHistoryPushed = false;
    try {
      if (history.state && history.state.hikeRadPanel) {
        gRadIgnorePopstateCount++;
        history.back();
      }
    } catch (e) {}
  } else if (!act.popHistory) {
    gRadHistoryPushed = false;
  }
  if (wasOpen) {
    if (typeof gUpdateCross === 'function') gUpdateCross();
    if (typeof gTickHud === 'function') gTickHud();
  }
}

export function renderRadiusInfoCard() {
  if (!coreState.gRadProt) return;
  const r = Math.round(coreState.gRadProt.radiusM);
  const presets = [
    { m: 250, l: '250m' },
    { m: 500, l: '500m' },
    { m: 1000, l: '1km' },
    { m: 2000, l: '2km' },
    { m: 5000, l: '5km' }
  ];
  let h = '<div class="radPanel">' +
    '<b class="big">' + t('rad.legacyTitle', { val: fmtD(r) }) + '</b>' +
    '<div class="radStats">' + t('rad.legacyStats', { diam: fmtD(2 * r), area: (Math.PI * r * r / 1e6).toFixed(3) }) + '</div>';
  if (coreState.gRadProt.edge) {
    h += '<div class="radStats">' + t('rad.legacyAz') + ' <b>' + brg(bearing(coreState.gRadProt.center, coreState.gRadProt.edge)) + '</b></div>';
  }
  h += '<span class="radFollowNote' + (coreState.gRadProt.followMe ? '' : ' fixed') + '">' + (coreState.gRadProt.followMe ? t('rad.legacyFollow') : t('rad.legacyFixed')) + '</span>';
  h += '<div class="radQuickRow">';
  for (let i = 0; i < presets.length; i++) {
    const p = presets[i];
    const cls = Math.abs(r - p.m) < 0.5 ? 'radOn' : 'gray';
    h += '<button type="button" class="' + cls + '" onclick="setRadiusSize(' + p.m + ')">' + p.l + '</button>';
  }
  h += '</div>' +
    '<div class="radCustomRow">' +
      '<button type="button" class="gray radStep" onclick="stepRadiusSize(-1)" aria-label="' + t('rad.stepDown') + '">−</button>' +
      '<div class="radInWrap"><input id="radMetersIn" type="number" inputmode="numeric" min="10" max="500000" value="' + r + '" aria-label="' + t('rad.legacyMetersAria') + '" onkeydown="if(event.key===\'Enter\'){event.preventDefault();confirmRadiusPanel();}"/><span class="radUnit">m</span></div>' +
      '<button type="button" class="radApply" onclick="confirmRadiusPanel()" aria-label="' + t('rad.legacyConfirmAria') + '" title="' + t('rad.legacyConfirmTitle') + '">✓</button>' +
      '<button type="button" class="gray radStep" onclick="stepRadiusSize(1)" aria-label="' + t('rad.stepUp') + '">+</button>' +
    '</div>' +
    '<div class="radActRow">' +
      '<button type="button" class="' + (coreState.gRadProt.followMe ? 'on' : 'gray') + '" onclick="toggleRadiusFollow()">' + (coreState.gRadProt.followMe ? t('rad.legacyGpsOn') : t('rad.legacyFollowGps')) + '</button>' +
      '<button type="button" class="red off" onclick="clearRadius()">' + t('rad.legacyOff') + '</button>' +
    '</div></div>';
  const wasOpen = gRadPanelOpen;
  coreState.info.innerHTML = h;
  gRadPanelOpen = true;
  if (!wasOpen) {
    gRadPanelOpenedAt = Date.now();
    pushRadiusPanelHistory();
  }
}

export function updateRadiusCenter(ll) {
  if (!coreState.gRadProt || !ll) return;
  coreState.gRadProt.center = L.latLng(ll.lat, ll.lng);
  coreState.gRadProt.edge = null;
  syncRadiusGeoJson();
  const pitch = (coreState.map && coreState.map._ml && typeof coreState.map._ml.getPitch === 'function') ? (Number(coreState.map._ml.getPitch()) || 0) : 0;
  if (pitch <= 5) {
    if (coreState.gRadProt.marker && coreState.tools.hasLayer(coreState.gRadProt.marker)) {
      coreState.gRadProt.marker.setLatLng(coreState.gRadProt.center);
      syncProtractorBearing();
      updateProtractorHeading();
    } else {
      redrawRadiusProtractor();
    }
  } else if (coreState.gRadProt.marker) {
    removeProtractorMarker();
  }
}

export function setRadiusSize(meters, opts = {}) {
  const r = Math.min(500000, Math.max(10, Math.round(Number(meters) || 0)));
  if (!r) return;
  const center = (coreState.gRadProt && coreState.gRadProt.followMe && coreState.me)
    ? coreState.me
    : (coreState.gRadProt ? coreState.gRadProt.center : (coreState.me || coreState.map.getCenter()));
  const followMe = coreState.gRadProt ? !!coreState.gRadProt.followMe : !!coreState.me;
  drawRadius(center, r, null, { followMe, fit: true, renderCard: opts.renderCard !== false });
}

export function stepRadiusSize(dir) {
  const cur = coreState.gRadProt ? coreState.gRadProt.radiusM : 500;
  setRadiusSize(HikeMath.stepRadiusMeters(cur, dir));
}

export function confirmRadiusPanel() {
  const el = $('radMetersIn');
  const act = HikeMath.resolveRadiusPanelDismissAction({
    trigger: 'confirm',
    inputVal: el ? el.value : null,
    currentRadiusM: coreState.gRadProt ? coreState.gRadProt.radiusM : 500
  });
  if (el && typeof el.blur === 'function') el.blur();
  if (act.applyRadiusM != null) {
    setRadiusSize(act.applyRadiusM, { renderCard: false });
  }
  closeRadiusPanel({ trigger: 'confirm' });
}

export function applyRadiusInput() {
  confirmRadiusPanel();
}

export function toggleRadiusFollow() {
  if (!coreState.gRadProt) return;
  if (!coreState.gRadProt.followMe) {
    if (!coreState.me) {
      startWatch();
      coreState.gRadProt.followMe = true;
    } else {
      coreState.gRadProt.followMe = true;
      coreState.gRadProt.center = L.latLng(coreState.me.lat, coreState.me.lng);
      coreState.gRadProt.edge = null;
      syncRadiusGeoJson();
      redrawRadiusProtractor();
    }
  } else {
    coreState.gRadProt.followMe = false;
  }
  renderRadiusInfoCard();
  if (typeof gTickHud === 'function') gTickHud();
}

export function clearRadius(silent = false) {
  removeProtractorMarker();
  coreState.gRadProt = null;
  coreState.rCenter = null;
  if (coreState.map && typeof coreState.map.clearRadiusGeoJson === 'function') coreState.map.clearRadiusGeoJson();
  if (!silent) {
    closeRadiusPanel({ trigger: 'off' });
    coreState.info.innerHTML = '';
    if (typeof gUpdateCross === 'function') gUpdateCross();
    if (typeof gTickHud === 'function') gTickHud();
  }
}

export function radiusClick(p) {
  if (!coreState.rCenter) {
    coreState.tools.clearLayers();
    clearRadius(true);
    coreState.rCenter = p;
    dot(p, '#2e7d32');
    label(p, 'C');
    coreState.info.innerHTML = '';
    gTickHud();
    return;
  }
  drawRadius(coreState.rCenter, dist(coreState.rCenter, p), p, { followMe: false });
  coreState.rCenter = null;
}

export function drawRadius(c, r, edge, opts = {}) {
  compassListen();
  coreState.tools.clearLayers();
  clearRadius(true);
  const center = L.latLng(c.lat, c.lng);
  const radiusM = Math.max(1, Number(r) || 0);
  if (typeof gRadStr !== 'undefined') gRadStr = String(Math.round(radiusM));
  const edgePt = edge ? L.latLng(edge.lat, edge.lng) : null;
  const followMe = !edgePt && Boolean(opts && opts.followMe);
  coreState.gRadProt = { center, radiusM, edge: edgePt, followMe, marker: null, spec: null };
  syncRadiusGeoJson();
  if (opts.renderCard !== false) renderRadiusInfoCard();
  if (!opts || opts.fit !== false) {
    const ring = HikeMath.buildGeodeticCircleRing(center, radiusM, 64);
    if (ring && ring.length >= 4) {
      const b = L.latLngBounds(ring.map(pt => L.latLng(pt[1], pt[0])));
      coreState.map.fitBounds(b, { paddingTopLeft: [50, 186], paddingBottomRight: [50, 112] });
    }
  }
  redrawRadiusProtractor();
}

export function initRadiusListeners() {
  document.addEventListener('pointerdown', e => {
    if (!isRadiusPanelOpen()) return;
    if (Date.now() - gRadPanelOpenedAt < 120) return;
    const ipEl = $('ip');
    if (ipEl && ipEl.contains(e.target)) return;
    closeRadiusPanel({ trigger: 'outside' });
  }, true);
  if (typeof addEventListener === 'function') {
    addEventListener('popstate', () => {
      if (gRadIgnorePopstateCount > 0) {
        gRadIgnorePopstateCount--;
        return;
      }
      if (isRadiusPanelOpen()) {
        closeRadiusPanel({ fromPopstate: true });
      } else {
        gRadHistoryPushed = false;
      }
    });
  }
  coreState.map.on('zoomstart', () => {
    const iconEl = getProtractorEl();
    if (iconEl) iconEl.style.opacity = '0';
  });
  coreState.map.on('zoomend viewreset', redrawRadiusProtractor);
  let radRotRaf = 0;
  const flushRadRot = () => {
    radRotRaf = 0;
    if (coreState.gRadProt && coreState.gRadProt.marker) syncProtractorBearing();
  };
  coreState.map.on('rotate', () => {
    if (!coreState.gRadProt || !coreState.gRadProt.marker) return;
    if (typeof requestAnimationFrame !== 'function') { flushRadRot(); return; }
    if (!radRotRaf) radRotRaf = requestAnimationFrame(flushRadRot);
  });
  coreState.map.on('rotateend', () => {
    if (radRotRaf && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(radRotRaf); radRotRaf = 0; }
    flushRadRot();
  });
  coreState.map.on('pitch pitchend', () => {
    if (!coreState.gRadProt) return;
    const pitch = (coreState.map && coreState.map._ml && typeof coreState.map._ml.getPitch === 'function') ? (Number(coreState.map._ml.getPitch()) || 0) : 0;
    if (pitch > 5) {
      if (coreState.gRadProt.marker) removeProtractorMarker();
    } else if (!coreState.gRadProt.marker) {
      redrawRadiusProtractor();
    }
  });
}
