// ViaPeak — Search, Local Index, GPX Routes, Backup & Track Recording (Thin ESM Entry)
import {
  searchState,
  refPt,
  nf,
  fj
} from './search/state.js';
import {
  tr,
  KIND
} from './search/text.js';
import {
  syncSearchClearBtn,
  closeSearch,
  gPickSearchRow
} from './search/recent-nav.js';
import {
  namesCycleRad,
  namesOpen,
  opTest,
  namesGo,
  namesClearAsk,
  namesClearYes,
  initLocalIndexAuto
} from './search/local-index.js';
import {
  gClearSearchInput,
  renderQuickSuggest
} from './search/results-ui.js';
import {
  gQuickSearch,
  runSearch,
  initSearchInputListeners
} from './search/live.js';
import {
  exportGpx,
  tracksOpen,
  trkShow,
  trkFollow,
  trkRenameOpen,
  trkRenameSave,
  backupOpen,
  backupExport,
  initTrackInputListeners
} from './search/tracks.js';
import {
  syncWakeLock,
  toggleKeepAwake,
  toggleAutoOled,
  gOledToggle,
  initPowerLifecycle
} from './search/power.js';
import {
  recColor,
  recElapsed,
  recNextColor,
  recTogglePause,
  recPoint,
  recStop,
  recDiscard,
  recAskStop,
  recAskDiscard,
  recAskStart,
  recConfirmStart,
  recCancelAsk,
  recDoRecover,
  initRecordingRecovery
} from './search/recording.js';
import { onLangChange } from './core/i18n.js';

/* ---------- Public Window Contract (ESM Bridge) ---------- */
Object.defineProperty(window, 'curTrack', {
  get: () => searchState.curTrack,
  set: (v) => { searchState.curTrack = v; },
  configurable: true
});
Object.defineProperty(window, 'idxCancel', {
  get: () => searchState.idxCancel,
  set: (v) => { searchState.idxCancel = v; },
  configurable: true
});
Object.defineProperty(window, 'tPh', {
  get: () => searchState.tPh,
  set: (v) => { searchState.tPh = v; },
  configurable: true
});
Object.defineProperty(window, 'gRenKbdOn', {
  get: () => searchState.renKbdOn,
  set: (v) => { searchState.renKbdOn = v; },
  configurable: true
});
Object.defineProperty(window, 'gRenKr', {
  get: () => searchState.renKr,
  set: (v) => { searchState.renKr = v; },
  configurable: true
});
Object.defineProperty(window, 'gRenKc', {
  get: () => searchState.renKc,
  set: (v) => { searchState.renKc = v; },
  configurable: true
});
Object.defineProperty(window, 'gBgWarnPending', {
  get: () => searchState.bgWarnPending,
  set: (v) => { searchState.bgWarnPending = v; },
  configurable: true
});
Object.defineProperty(window, 'gLastPlace', {
  get: () => searchState.lastPlace,
  set: (v) => { searchState.lastPlace = v; },
  configurable: true
});
Object.defineProperty(window, 'PL', {
  get: () => searchState.PL,
  set: (v) => { searchState.PL = v; },
  configurable: true
});
Object.defineProperty(window, 'rec', {
  get: () => searchState.rec,
  set: (v) => { searchState.rec = v; },
  configurable: true
});
Object.defineProperty(window, 'gKeepAwake', {
  get: () => searchState.keepAwake,
  set: (v) => { searchState.keepAwake = v; },
  configurable: true
});
Object.defineProperty(window, 'gLastActAt', {
  get: () => searchState.lastActAt,
  set: (v) => { searchState.lastActAt = v; },
  configurable: true
});
Object.defineProperty(window, 'gOledOn', {
  get: () => searchState.oledOn,
  set: (v) => { searchState.oledOn = v; },
  configurable: true
});
Object.defineProperty(window, 'gAutoOled', {
  get: () => searchState.autoOled,
  set: (v) => { searchState.autoOled = v; },
  configurable: true
});

window.trackCache = searchState.trackCache;
window.KIND = KIND;

window.tr = tr;
window.fj = fj;
window.nf = nf;
window.refPt = refPt;
window.syncSearchClearBtn = syncSearchClearBtn;
window.gClearSearchInput = gClearSearchInput;
window.closeSearch = closeSearch;
window.gPickSearchRow = gPickSearchRow;
window.renderQuickSuggest = renderQuickSuggest;
window.gQuickSearch = gQuickSearch;
window.runSearch = runSearch;
window.namesCycleRad = namesCycleRad;
window.namesOpen = namesOpen;
window.opTest = opTest;
window.namesGo = namesGo;
window.namesClearAsk = namesClearAsk;
window.namesClearYes = namesClearYes;
window.tracksOpen = tracksOpen;
window.trkShow = trkShow;
window.trkFollow = trkFollow;
window.trkRenameOpen = trkRenameOpen;
window.trkRenameSave = trkRenameSave;
window.exportGpx = exportGpx;
window.backupOpen = backupOpen;
window.backupExport = backupExport;
window.recColor = recColor;
window.recElapsed = recElapsed;
window.recNextColor = recNextColor;
window.recTogglePause = recTogglePause;
window.recPoint = recPoint;
window.recStop = recStop;
window.recDiscard = recDiscard;
window.recAskStop = recAskStop;
window.recAskDiscard = recAskDiscard;
window.recAskStart = recAskStart;
window.recConfirmStart = recConfirmStart;
window.recCancelAsk = recCancelAsk;
window.recDoRecover = recDoRecover;
window.syncWakeLock = syncWakeLock;
window.toggleKeepAwake = toggleKeepAwake;
window.toggleAutoOled = toggleAutoOled;
window.gOledToggle = gOledToggle;

initLocalIndexAuto();
initSearchInputListeners();
initTrackInputListeners();
initPowerLifecycle();
initRecordingRecovery();

onLangChange(() => {
  const sb = $('sb');
  if (sb && sb.style.display && sb.style.display !== 'none') {
    const qVal = ($('q') && $('q').value || '').trim();
    if (qVal.length >= 2) runSearch(qVal, false);
    else renderQuickSuggest();
    if (typeof gSearchRenderFocus === 'function') gSearchRenderFocus();
  }
});


