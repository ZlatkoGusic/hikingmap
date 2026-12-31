// ViaPeak — Thin ESM entry for Handheld/Touch UI, Main Menu, 5-Day Weather Ensemble & PWA/Native Bridge
import { coreState } from './core/state.js';
import { onLangChange } from './core/i18n.js';
import { initAuth, onAuthNotice } from './core/auth.js';
import { initCloudSync } from './core/sync.js';
import { renderGpsLocCard } from './core/gps-card.js';
import {
  uiState,
  gLayers,
  initUiPersistedState,
  gBeep,
  gAimActive,
  gViewAtCross,
  gOverlayBlocksStatus,
  gSheetHighlight
} from './ui/state.js';
import { HikePlatform, initPlatform } from './ui/platform.js';
import { gSelectLayerById, initUiLayers } from './ui/layers.js';
import { gSyncTouchBar, gUpdateCross, initSheetObservers } from './ui/hud-bar.js';
import {
  gTickHud,
  gPanDir,
  gPickCenter,
  gMenuClose,
  initHudMapListeners
} from './ui/hud.js';
import {
  openPointInfo,
  closePointInfo,
  handlePointInfoBack,
  redrawPointInfoPin,
  getLastPointInfoResult,
  refreshPointInfoLang
} from './ui/point-info.js';
import {
  openBearingStandby,
  pickBearingPoint,
  closeBearingCard,
  handleBearingBack,
  redrawBearingOverlay,
  getLastBearingResult,
  hasBearingStart,
  undoBearingPoint,
  refreshBearingCardLang
} from './ui/bearing-card.js';
import {
  renderMeasureCard,
  closeMeasureCard,
  handleMeasureBack
} from './ui/measure-card.js';
import {
  renderRadiusCard,
  closeRadiusCard,
  handleRadiusBack
} from './ui/radius-card.js';
import {
  renderMarkerCard,
  closeMarkerCard,
  handleMarkerBack
} from './ui/marker-card.js';
import {
  renderRoutePlanCard,
  closeRoutePlanCard,
  handleRoutePlanBack
} from './ui/route-plan-card.js';
import {
  renderReturnZoneCard,
  closeReturnZoneCard,
  handleReturnZoneBack
} from './ui/return-zone-card.js';
import {
  gRadTap,
  trkHideMap,
  trkDelAsk,
  trkDelYes
} from './ui/radius-tracks.js';
import {
  gMkKbdToggle,
  gMkKbdTap,
  gRenKbdRender,
  gRenKbdToggle,
  gRenKbdTap,
  gSearchRenderFocus,
  gKbdTap,
  gKbdRender,
  gOpenSearch,
  gCloseSearch,
  initKeyboardObservers
} from './ui/keyboards.js';
import {
  bindTouchModeHandlers,
  gSetTouchMode,
  gLocCycle,
  initTouchMode
} from './ui/touch-mode.js';
import { wxResetNow, wxSetModel } from './ui/weather-chart.js';
import { gOpenWeather, getCachedWeatherSnapshot, wxRefreshLang } from './ui/weather-open.js';
import { bindMenuItemsHandlers } from './ui/menu-items.js';
import {
  bindAccountSheetHandlers,
  toggleAccountSheet,
  closeAccountSheet,
  getAccountSheetView
} from './ui/account-sheet.js';
import { bindBottomBarHandlers, createContextActions } from './ui/bottom-bar-context.js';
import { initSheetDismiss } from './ui/sheet-dismiss.js';
import { initToolCardLayout } from './ui/tool-card-layout.js';
import { initNavBannerLayout } from './ui/nav-banner-layout.js';
import { showAuthRedirectToast } from './ui/account-auth-view.js';
import { initTheme, gApplyTheme } from './ui/theme-controller.js';
import {
  bindMenuCoreHandlers,
  gOpenFolderMenu,
  gOpenLayersMenu,
  gOpenCalRootMenu,
  gMenuTap,
  gMenuRender,
  gMenuToggle,
  gStatusTap
} from './ui/menu-core.js';
import { gTouchToolTap, gKey } from './ui/key-dispatch.js';
import { initDeckControls } from './ui/deck-buttons.js';
import { initMenuThumbSlide, initKeyboardShortcuts } from './ui/menu-slide-keys.js';

initUiPersistedState();

const UI_WINDOW_STATE_KEYS = [
  'gTouchMode', 'gStack', 'gIdx', 'gLayIdx', 'gSheetIdx', 'gObjPick',
  'gNavExitUntil', 'gTrkClearUntil',
  'gSnapMk', 'gSnapTrk', 'gSnapRtIdx', 'gSnapAltIdx', 'gSnapRouteOpen', 'gSnapCool',
  'gReturnMenu', 'gSearchZone', 'gSearchPrevZone', 'gActiveQuickCat',
  'gMkKbdOn', 'gMkKr', 'gMkKc', 'gRadStr',
  'gWxOn', 'gWxUnbindWin',
  'gThemeId', 'gMarkMode', 'gMarkDraftPaused', 'gNavRulerMode', 'gVpMovedSincePick'
];
for (const key of UI_WINDOW_STATE_KEYS) {
  Object.defineProperty(window, key, {
    get: () => uiState[key],
    set: (v) => { uiState[key] = v; },
    configurable: true
  });
}
window.gLayers = gLayers;

initDeckControls(gKey);
initMenuThumbSlide(gKey);
initKeyboardShortcuts(gKey);

window.HikePlatform = HikePlatform;
Object.assign(window, {
  gSetTouchMode,
  gLocCycle,
  gApplyTheme,
  gSelectLayerById,
  gTouchToolTap,
  gBeep,
  gAimActive,
  gViewAtCross,
  gOverlayBlocksStatus,
  gSyncTouchBar,
  gUpdateCross,
  gTickHud,
  gStatusTap,
  gMkKbdToggle,
  gMkKbdTap,
  gRenKbdRender,
  gRenKbdToggle,
  gRenKbdTap,
  gSearchRenderFocus,
  gKbdRender,
  gKbdTap,
  gOpenSearch,
  gSheetHighlight,
  gOpenFolderMenu,
  gOpenLayersMenu,
  gMenuTap,
  gMenuRender,
  gMenuToggle,
  gMenuClose,
  gPanDir,
  gKey,
  gRadTap,
  trkHideMap,
  trkDelAsk,
  trkDelYes,
  gOpenWeather,
  wxSetModel,
  wxResetNow,
  gOpenPointInfo: openPointInfo,
  gClosePointInfo: closePointInfo,
  gHandlePointInfoBack: handlePointInfoBack,
  gRedrawPointInfoPin: redrawPointInfoPin,
  gLastPointInfoResult: getLastPointInfoResult,
  gOpenBearingStandby: openBearingStandby,
  gPickBearingPoint: pickBearingPoint,
  gCloseBearingCard: closeBearingCard,
  gHandleBearingBack: handleBearingBack,
  gRedrawBearingOverlay: redrawBearingOverlay,
  gLastBearingResult: getLastBearingResult,
  gHasBearingStart: hasBearingStart,
  gUndoBearingPoint: undoBearingPoint,
  gRenderMeasureCard: renderMeasureCard,
  gCloseMeasureCard: closeMeasureCard,
  gHandleMeasureBack: handleMeasureBack,
  gRenderRadiusCard: renderRadiusCard,
  gCloseRadiusCard: closeRadiusCard,
  gHandleRadiusBack: handleRadiusBack,
  gRenderMarkerCard: renderMarkerCard,
  gCloseMarkerCard: closeMarkerCard,
  gHandleMarkerBack: handleMarkerBack,
  gRenderRoutePlanCard: renderRoutePlanCard,
  gCloseRoutePlanCard: closeRoutePlanCard,
  gHandleRoutePlanBack: handleRoutePlanBack
});

bindTouchModeHandlers({
  onMenuRender: () => gMenuRender(),
  onCloseAccountSheet: (sync) => closeAccountSheet(sync)
});
bindAccountSheetHandlers({
  onApplyTheme: (id, save) => gApplyTheme(id, save),
  onOpenLayersMenu: () => gOpenLayersMenu(),
  onOpenCalRoot: () => gOpenCalRootMenu()
});
bindMenuCoreHandlers({
  onToggleTouchAccount: (force) => toggleAccountSheet(force),
  onCloseAccountSheet: (sync) => closeAccountSheet(sync)
});
bindMenuItemsHandlers({
  onMenuRender: () => gMenuRender(),
  onApplyTheme: (id, save) => gApplyTheme(id, save)
});
initPlatform({ onMenuRender: () => gMenuRender() });
initUiLayers();
initSheetObservers({
  onRecQuickTap: () => {
    closeAccountSheet(false);
    const menuEl = $('gMenu');
    if (menuEl && menuEl.classList.contains('on')) gMenuClose(false);
    const sbEl = $('sb');
    if (sbEl && (sbEl.classList.contains('g-open') || sbEl.style.display === 'flex' || sbEl.style.display === 'block')) gKey('back');
    gBeep(true);
    if (typeof rec !== 'undefined' && rec) {
      if (typeof recAskStop === 'function') recAskStop();
    } else if (typeof recAskStart === 'function') {
      recAskStart();
    }
  }
});
const ctxActions = createContextActions({
  closeAccountSheet,
  gMenuClose,
  gCloseSearch,
  closePointInfo,
  closeBearingCard,
  hasBearingStart,
  gMkKbdToggle,
  gRenKbdToggle,
  gSheetHighlight,
  gUpdateCross,
  gTickHud,
  gPickCenter
});
bindBottomBarHandlers({
  getAccountView: getAccountSheetView,
  onBackOne: () => gKey('back'),
  onGoToMap: ctxActions.goToCleanMap,
  onToolPrimary: ctxActions.handleToolPrimary,
  onToolSmartBack: ctxActions.handleToolSmartBack,
  onToolExit: ctxActions.handleToolExit
});
initSheetDismiss({
  onDismissTop: () => gKey('back'),
  onDismissAll: ctxActions.goToCleanMap
});
initToolCardLayout();
initNavBannerLayout();

initKeyboardObservers();
initHudMapListeners();
initTouchMode();
initTheme();
onAuthNotice(showAuthRedirectToast);
initAuth();
initCloudSync();
if (coreState.returnZoneApi) {
  coreState.returnZoneApi.bindUi({
    renderCard: renderReturnZoneCard,
    closeCard: closeReturnZoneCard,
    handleBack: handleReturnZoneBack
  });
  coreState.returnZoneApi.bindWeatherGetter(getCachedWeatherSnapshot);
}
onLangChange(() => {
  if (uiState.gWxOn) wxRefreshLang();
  const infoEl = typeof $ === 'function' ? $('info') : document.getElementById('info');
  if (!infoEl) return;
  if (infoEl.querySelector('[data-vp-tool="point-info"]')) refreshPointInfoLang();
  else if (infoEl.querySelector('[data-vp-tool="bearing"]')) refreshBearingCardLang();
  else if (infoEl.querySelector('[data-vp-tool="measure"]')) renderMeasureCard();
  else if (infoEl.querySelector('[data-vp-tool="radius"]')) renderRadiusCard();
  else if (infoEl.querySelector('[data-vp-tool="marker"]')) renderMarkerCard();
  else if (infoEl.querySelector('[data-vp-tool="route-plan"]')) renderRoutePlanCard();
  else if (infoEl.querySelector('[data-vp-tool="return-zone"]')) renderReturnZoneCard();
  else if (infoEl.querySelector('[data-vp-tool="gps-loc"]')) renderGpsLocCard();
});
