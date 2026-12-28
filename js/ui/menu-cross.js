// ViaPeak — Crosshair / Point-on-Map Submenu Helpers (Level 4: split from menu-items.js)
import { uiState, gCrossLatLng } from './state.js';
import { gUpdateCross } from './hud-bar.js';
import { gMenuClose, gTickHud } from './hud.js';
import { gOpenRadius } from './radius-tracks.js';
import { gOpenSearch } from './keyboards.js';
import { t } from '../core/i18n.js';

export function isTouchCrossUi() {
  return typeof document !== 'undefined' && document.body && document.body.classList.contains('g-touch');
}

export function getCrossMeta() {
  const top = uiState.gStack[uiState.gStack.length - 1];
  const locked = HikeMath.resolveFrozenMenuPoint((top && top.pt) || uiState.gMenuCrossPt, gCrossLatLng()) || gCrossLatLng();
  const p = L.latLng(locked.lat, locked.lng);
  const nearNm = gLastPlace && gLastPlace.ll && dist(p, gLastPlace.ll) < 250 ? String(gLastPlace.name || '').trim() : '';
  const hasGps = !!(me && Number.isFinite(me.lat) && Number.isFinite(me.lng));
  const dM = hasGps ? dist(me, p) : NaN;
  const bDeg = hasGps ? bearing(me, p) : NaN;
  const gpsSub = Number.isFinite(dM) && Number.isFinite(bDeg) ? fmtD(dM) + ' · ' + brg(bDeg) : '';
  const llTxt = Number.isFinite(p.lat) && Number.isFinite(p.lng) ? fmtLL(p) : '';
  const subPt = gpsSub || llTxt;
  const hdrSub = nearNm && gpsSub ? nearNm + ' · ' + gpsSub : gpsSub ? gpsSub : nearNm ? nearNm + (llTxt ? ' · ' + llTxt : '') : llTxt;
  return { p, nearNm, subPt, hdrSub };
}

export function gCrossSubItems() {
  const { p, nearNm, subPt } = getCrossMeta();
  const mapPt = t('menu.crossMapPoint');
  if (isTouchCrossUi()) {
    const grpM = t('menu.crossGrpMeasure'), grpA = t('menu.crossGrpAround'), grpG = t('menu.crossGrpGuide');
    return [
      { grp: grpM, span: 2, ico: 'ruler', tone: 'sky', t: t('menu.crossShortMeasure'), fn: () => { gMenuClose(); locLock = false; setMode('measure', true); measureAdd(p); gUpdateCross(); gTickHud(); } },
      { grp: grpM, span: 2, ico: 'compass', tone: 'sky', t: t('menu.crossShortAzimuth'), fn: () => { gMenuClose(); locLock = false; setMode('bearing', true); bearingTo(p); gUpdateCross(); gTickHud(); } },
      { grp: grpM, span: 2, ico: 'circleDot', tone: 'amber', t: t('menu.crossShortRadius'), fn: () => { gMenuClose(); gOpenRadius(p); } },
      { grp: grpA, span: 2, ico: 'pin', tone: 'amber', t: t('menu.crossShortPin'), cls: 'mkAct', fn: () => { gMenuClose(); markForm({ lat: p.lat, lng: p.lng, name: nearNm }); } },
      { grp: grpA, span: 2, ico: 'horizon', tone: 'sky', t: t('menu.crossShortHorizon'), fn: () => { gMenuClose(true); gOpenHorizon(p, nearNm); } },
      { grp: grpA, span: 2, ico: 'search', tone: 'slate', t: t('menu.crossShortSearch'), fn: () => { gMenuClose(); gOpenSearch(); } },
      { grp: grpG, span: 3, ico: 'routePlan', tone: 'sky', t: t('menu.crossShortPlan'), fn: () => { gMenuClose(); locLock = false; if (typeof gOpenRoutePlan === 'function') gOpenRoutePlan({ startPt: { lat: p.lat, lng: p.lng, label: nearNm } }); } },
      { grp: grpG, span: 3, ico: 'nav', tone: 'sky', t: t('menu.crossShortReturn'), fn: () => { gMenuClose(); navTo(p, nearNm || mapPt); gUpdateCross(); gTickHud(); } },
      { grp: grpG, span: 3, prio: 'pri', ico: 'routeTo', tone: 'green', t: t('menu.crossShortRouteTo'), fn: () => { routeToPoint(p, nearNm); } },
      { grp: grpG, span: 3, prio: 'hi', ico: 'elevation', tone: 'green', t: t('menu.crossShortInfo'), fn: () => { gMenuClose(); locLock = false; setMode('elev', true); elevAt(p); gUpdateCross(); gTickHud(); } }
    ];
  }
  return [
    { ico: 'pin', tone: 'amber', t: t('menu.crossAddPin'), s: nearNm || subPt, cls: 'mkAct', fn: () => { gMenuClose(); markForm({ lat: p.lat, lng: p.lng, name: nearNm }); } },
    { ico: 'routeTo', tone: 'green', t: t('menu.crossShortRouteTo'), s: me ? t('menu.crossRouteFromMe', { pt: subPt }) : t('menu.crossRouteFromGps'), fn: () => { routeToPoint(p, nearNm); } },
    { ico: 'routePlan', tone: 'sky', t: t('menu.crossPlanFrom'), s: t('menu.crossPlanSub'), fn: () => { gMenuClose(); locLock = false; if (typeof gOpenRoutePlan === 'function') gOpenRoutePlan({ startPt: { lat: p.lat, lng: p.lng, label: nearNm } }); } },
    { ico: 'nav', tone: 'sky', t: t('menu.crossNavTo'), s: t('menu.crossNavSub'), fn: () => { gMenuClose(); navTo(p, nearNm || mapPt); gUpdateCross(); gTickHud(); } },
    { ico: 'elevation', tone: 'green', t: t('menu.crossShortInfo'), s: t('menu.crossInfoSub'), fn: () => { gMenuClose(); locLock = false; setMode('elev', true); elevAt(p); gUpdateCross(); gTickHud(); } },
    { ico: 'ruler', tone: 'sky', t: t('menu.crossMeasureFrom'), s: t('menu.crossMeasureSub'), fn: () => { gMenuClose(); locLock = false; setMode('measure', true); measureAdd(p); gUpdateCross(); gTickHud(); } },
    { ico: 'compass', tone: 'sky', t: me ? t('menu.crossAzGps') : t('menu.crossAzFrom'), s: me ? t('menu.crossAzGpsSub', { pt: subPt }) : t('menu.crossAzFromSub'), fn: () => { gMenuClose(); locLock = false; setMode('bearing', true); bearingTo(p); gUpdateCross(); gTickHud(); } },
    { ico: 'circleDot', tone: 'amber', t: t('menu.crossRadFrom'), s: t('menu.crossRadSub'), fn: () => { gMenuClose(); gOpenRadius(p); } },
    { ico: 'horizon', tone: 'sky', t: t('menu.crossViewFrom'), s: t('menu.crossViewSub'), fn: () => { gMenuClose(true); gOpenHorizon(p, nearNm); } },
    { ico: 'search', tone: 'slate', t: t('menu.search'), s: t('menu.searchSub'), fn: () => { gMenuClose(); gOpenSearch(); } }
  ];
}
