// ViaPeak — Compass Sky Ray Overlay, Action Bar Sync & Alignment Prompt Sheet (Level 2)
import { navState, fmtSign } from './state.js';
import { t, getLang } from '../core/i18n.js';

export function drawSunRay(ref, az, kind) {
  if (navState.calLine) { map.removeLayer(navState.calLine); navState.calLine = null; }
  if (navState.calPin) { map.removeLayer(navState.calPin); navState.calPin = null; }
  const modeK = kind === true ? 'shadow' : kind === false ? 'sun' : kind;
  navState.calSunSt = { ref, az, shadow: modeK };
  const z = map.getZoom(), p0 = map.project(ref, z), ar = rad(az), dx = Math.sin(ar), dy = -Math.cos(ar);
  const pFar = map.unproject(p0.add([dx * 900, dy * 900]), z);
  const pBadge = map.unproject(p0.add([dx * 130, dy * 130]), z);
  const azR = Math.round(az);
  const cfg = {
    sun: { col: '#ff9f1c', dash: null, cls: '', lbl: t('comp.raySun', { az: azR }) },
    shadow: { col: '#cbd5e1', dash: '8 6', cls: ' sh', lbl: t('comp.rayShadow', { az: azR }) },
    moon: { col: '#00d4ff', dash: null, cls: ' mn', lbl: t('comp.rayMoon', { az: azR }) },
    polaris: { col: '#4ade80', dash: null, cls: ' pl', lbl: t('comp.rayPolaris') }
  }[modeK] || { col: '#ff9f1c', dash: null, cls: '', lbl: azR + '°' };
  navState.calLine = L.layerGroup([
    L.polyline([ref, pFar], { color: '#101214', weight: 8.5, dashArray: cfg.dash, opacity: .9 }),
    L.polyline([ref, pFar], { color: cfg.col, weight: 4.5, dashArray: cfg.dash, opacity: 1 })
  ]).addTo(map);
  navState.calPin = L.marker(pBadge, {
    interactive: false,
    icon: L.divIcon({ className: '', iconSize: [0, 0], html: '<div class="sunPin' + cfg.cls + '">' + esc(cfg.lbl) + '</div>' })
  }).addTo(map);
}

export function syncCalSkyUi() {
  const act = $('calSkyAct'), btn = $('calAlignSkyBtn'), optsEl = $('calSkyOpts');
  if (act && btn) {
    if (navState.calOn && navState.calSunSt) {
      const labels = {
        sun: t('comp.btnAlignSun'),
        shadow: t('comp.btnAlignShadow'),
        moon: t('comp.btnAlignMoon'),
        polaris: t('comp.btnAlignPolaris')
      };
      btn.textContent = navState.calSkyAligned
        ? t('comp.btnAlignedAgain')
        : (labels[navState.calSunSt.shadow] || t('comp.btnAlignTarget'));
      btn.classList.toggle('done', !!navState.calSkyAligned);
      act.style.display = 'flex';
    } else {
      act.style.display = 'none';
    }
  }
  if (optsEl) {
    if (navState.calOn && navState.calSunSt && navState.gSkyList.length > 1) {
      optsEl.style.display = 'flex';
      optsEl.innerHTML = navState.gSkyList.map((o, i) =>
        '<button type="button" class="' + (i === navState.gSkyIdx ? 'on' : '') + '" onclick="calSky(' + i + ')">' + esc(o.lbl) + '</button>'
      ).join('');
    } else {
      optsEl.style.display = 'none';
      optsEl.innerHTML = '';
    }
  }
}

export function gOpenCompassAlignPrompt() {
  const ref = me || map.getCenter();
  const sky = HikeMath.getSkyCalibrationOptions(ref.lat, ref.lng, new Date(), getLang());
  const skySub = sky.opts && sky.opts.length
    ? (sky.isDay ? t('comp.promptDay') : t('comp.promptNight')) + sky.opts.map(o => o.lbl).join(' / ')
    : t('comp.promptClearSky');
  const intro = navState.driftDeg != null
    ? t('comp.promptDrift', { val: fmtSign(navState.driftDeg) })
    : t('comp.promptIntro');
  sheet(
    '<div data-vp-sheet="cal-align">' +
    '<b>' + esc(t('comp.promptTitle')) + '</b>' +
    '<div class="kv"><small>' + esc(intro) + '</small></div>' +
    '<div class="calOptList">' +
      '<button type="button" class="calOptBtn" onclick="gStartStandardCompassCal()">' +
        '<strong>' + esc(t('comp.promptOpt1')) + '</strong>' +
        '<small>' + esc(t('comp.promptOpt1Sub')) + '</small>' +
      '</button>' +
      '<button type="button" class="calOptBtn gray" onclick="gStartWalkCompassCal()">' +
        '<strong>' + esc(t('comp.promptOptWalk')) + '</strong>' +
        '<small>' + esc(t('comp.promptOptWalkSub')) + '</small>' +
      '</button>' +
      '<button type="button" class="calOptBtn gray" onclick="gStartSkyCompassCal()">' +
        '<strong>' + esc(t('comp.promptOptSky')) + '</strong>' +
        '<small>' + esc(t('comp.promptOptSkySub', { sub: skySub })) + '</small>' +
      '</button>' +
    '</div>' +
    '<div class="calOptFoot">' +
      '<button type="button" class="gray" onclick="gDismissCalPill(true)">' + esc(t('comp.promptDontShow')) + '</button>' +
      '<button type="button" class="gray" onclick="gDismissCalPill(false)">' + esc(t('comp.promptClose')) + '</button>' +
    '</div>' +
    '</div>'
  );
}
