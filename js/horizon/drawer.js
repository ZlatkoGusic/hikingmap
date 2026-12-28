// ViaPeak — 2.5D Horizon peak/mountain list & detail drawer UI + target actions (Nivo 3)
import { hz, gHorizSyncCompBtn } from './state.js';
import { gHorizDraw } from './render.js';
import { t, getLang } from '../core/i18n.js';

let _onGloveRenderFocus = null;
let _onCloseHorizon = null;

export function gHorizBindDrawerHandlers(handlers = {}) {
  _onGloveRenderFocus = typeof handlers.onGloveRenderFocus === 'function' ? handlers.onGloveRenderFocus : null;
  _onCloseHorizon = typeof handlers.onCloseHorizon === 'function' ? handlers.onCloseHorizon : null;
}

export function gHorizCloseDrawer() {
  hz.drawerMode = '';
  hz.detailTgt = null;
  const dr = $('hzDrawer');
  if (dr) { dr.classList.remove('on'); dr.setAttribute('aria-hidden', 'true'); }
  if ($('hzListBtn')) $('hzListBtn').classList.remove('on');
  hz.gloveZone = 'pano';
  hz.gloveIdx = 0;
  if (typeof _onGloveRenderFocus === 'function') _onGloveRenderFocus();
}

export function gHorizToggleList() {
  if (hz.drawerMode === 'list') { gHorizCloseDrawer(); return; }
  hz.drawerMode = 'list';
  gHorizRenderDrawer();
}

export function gHorizSetListTab(tab) {
  hz.listTab = tab === 'all' ? 'all' : 'view';
  gHorizRenderDrawer();
}

export function gHorizOpenDetail(customTgt = null) {
  const t = customTgt || hz.locked;
  if (!t) return;
  hz.detailTgt = t;
  hz.drawerMode = 'detail';
  gHorizRenderDrawer();
}

export function gHorizPickFromList(idx, tab) {
  const hm = globalThis.HikeMath;
  const vl = hm.buildHorizonVisibleList(hz.targets, hz.az, hz.fov);
  const arr = tab === 'all' ? vl.allVisible : vl.inView;
  const t = arr[idx];
  if (!t) return;
  gHorizCloseDrawer();
  hz.followComp = false;
  hz.az = t.azDeg;
  hz.pitchOff = 0;
  gHorizSyncCompBtn();
  gHorizDraw(true);
}

export function gHorizRenderDrawer() {
  const dr = $('hzDrawer');
  if (!dr || !hz.drawerMode) return;
  const hm = globalThis.HikeMath;
  if ($('hzListBtn')) $('hzListBtn').classList.toggle('on', hz.drawerMode === 'list');
  const lang = getLang();
  if (hz.drawerMode === 'detail' && hz.detailTgt) {
    const tgt = hz.detailTgt;
    const det = hm.formatHorizonTargetDetails(tgt, hz.obs, lang);
    const subMtn = hz.mode === 'peaks'
      ? (tgt.mountain ? esc(t('hz.detMountain', { name: tgt.mountain })) : '')
      : (tgt.peakName && tgt.peakName !== tgt.name ? esc(t('hz.detHighestPeak', { name: tgt.peakName })) : '');
    const angTxt = (det.elevAngleDeg < 0 ? '−' : '+') + Math.abs(det.elevAngleDeg).toFixed(1) + '°';
    const grdTxt = (det.gradePct < 0 ? '−' : '+') + Math.abs(det.gradePct) + '%';
    dr.innerHTML =
      '<div class="hzDrHd">' +
        '<b><span class="hzBadge">' + esc(det.typeLabel) + '</span>' + esc(tgt.name) + '</b>' +
      '</div>' +
      '<div class="hzDrBody">' +
        (subMtn ? '<div class="hzInfoSub">' + subMtn + '</div>' : '') +
        '<div class="hzInfoGrid">' +
          '<div class="hzInfoBox"><span>' + esc(t('hz.lblElevation')) + '</span><b>' + det.eleM + ' m (' + det.relElevTxt + ')</b></div>' +
          '<div class="hzInfoBox"><span>' + esc(t('hz.lblDistance')) + '</span><b>' + esc(det.distTxt) + '</b></div>' +
          '<div class="hzInfoBox"><span>' + esc(t('hz.lblBearing')) + '</span><b>' + det.azDeg + '° ' + esc(det.dirTxt) + '</b></div>' +
          '<div class="hzInfoBox"><span>' + esc(t('hz.lblAngleGrade')) + '</span><b>' + angTxt + ' · ' + grdTxt + '</b></div>' +
          '<div class="hzInfoBox"><span>' + esc(t('hz.lblDepth')) + '</span><b>' + esc(det.depthLabel) + '</b></div>' +
          '<div class="hzInfoBox"><span>' + esc(t('hz.lblHikeEst')) + '</span><b>' + (det.estHikeTxt ? esc(det.estHikeTxt) : esc(t('hz.farHorizon'))) + '</b></div>' +
        '</div>' +
        '<div class="hzInfoSub">GPS: ' + esc(det.coordsTxt) + '</div>' +
        '<div class="hzInfoActs">' +
          '<button type="button" onclick="gHorizAct(\'route\', gHorizDetailTgt)">' + gIco('route', 'xs') + ' ' + esc(t('hz.btnRoutePeak')) + '</button>' +
          '<button type="button" class="sec" onclick="gHorizAct(\'nav\', gHorizDetailTgt)">' + gIco('nav', 'xs') + ' ' + esc(t('hz.btnGuideDir')) + '</button>' +
          '<button type="button" class="sec" onclick="gHorizAct(\'wx\', gHorizDetailTgt)">' + gIco('cloudSun', 'xs') + ' ' + esc(t('hz.btnWeatherUp')) + '</button>' +
          '<button type="button" class="sec" onclick="gHorizAct(\'mark\', gHorizDetailTgt)">' + gIco('pin', 'xs') + ' ' + esc(t('hz.btnSaveMark')) + '</button>' +
        '</div>' +
      '</div>';
  } else {
    const vl = hm.buildHorizonVisibleList(hz.targets, hz.az, hz.fov);
    if (hz.listTab === 'view' && vl.inViewCount === 0 && vl.totalCount > 0) hz.listTab = 'all';
    const items = hz.listTab === 'all' ? vl.allVisible : vl.inView;
    const rowsHtml = items.length ? items.map((tgt, idx) => {
      const det = hm.formatHorizonTargetDetails(tgt, hz.obs, lang);
      const parent = hz.mode === 'peaks' && tgt.mountain ? ' · ' + esc(tgt.mountain) : (hz.mode === 'mountains' && tgt.peakName && tgt.peakName !== tgt.name ? esc(t('hz.listPeakSuffix', { name: tgt.peakName })) : '');
      return '<button type="button" class="hzListRow' + (tgt.inView ? ' in-view' : '') + '" onclick="gHorizPickFromList(' + idx + ',\'' + hz.listTab + '\')">' +
        '<div class="hzListRowMain">' +
          '<b><span class="hzBadge">' + esc(det.typeLabel) + '</span>' + esc(tgt.name) + '</b>' +
          '<small>' + det.eleM + ' m (' + det.relElevTxt + ')' + parent + '</small>' +
        '</div>' +
        '<div class="hzListRowR">' + esc(det.distTxt) + '<span>' + det.azDeg + '° ' + esc(det.dirTxt) + '</span></div>' +
      '</button>';
    }).join('') : '<div class="hzInfoSub hzDrEmpty">' + esc(t(hz.mode === 'mountains' ? 'hz.listEmptyMtns' : 'hz.listEmptyPeaks')) + '</div>';

    dr.innerHTML =
      '<div class="hzDrHd">' +
        '<b>' + esc(t(hz.mode === 'mountains' ? 'hz.listTitleMtns' : 'hz.listTitlePeaks')) + '</b>' +
        '<div class="hzDrTabs">' +
          '<button type="button" class="hzDrTab' + (hz.listTab === 'view' ? ' on' : '') + '" onclick="gHorizSetListTab(\'view\')">' + esc(t('hz.tabInView', { n: vl.inViewCount })) + '</button>' +
          '<button type="button" class="hzDrTab' + (hz.listTab === 'all' ? ' on' : '') + '" onclick="gHorizSetListTab(\'all\')">' + esc(t('hz.tabAll360', { n: vl.totalCount })) + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="hzDrBody">' + rowsHtml + '</div>';
  }
  dr.classList.add('on');
  dr.setAttribute('aria-hidden', 'false');
  hz.gloveIdx = 0;
  if (typeof _onGloveRenderFocus === 'function') _onGloveRenderFocus();
}

export function gHorizAct(kind, customTgt = null) {
  const t = customTgt || hz.locked;
  if (!t) return;
  const L = globalThis.L;
  const ll = L.latLng(t.lat, t.lng);
  const fullName = hz.mode === 'peaks' && t.mountain ? t.name + ' (' + t.mountain + ')' : t.name;
  if (typeof _onCloseHorizon === 'function') _onCloseHorizon();
  if (kind === 'route') {
    routeToPoint(ll, fullName);
  } else if (kind === 'nav') {
    navTo(ll, fullName);
    gUpdateCross(); gTickHud();
  } else if (kind === 'wx') {
    gOpenWeather(ll, fullName);
  } else if (kind === 'mark') {
    markForm({ lat: t.lat, lng: t.lng, name: fullName, cat: t.subKind === 'viewpoint' ? 'viewpoint' : 'peak' });
  }
}
