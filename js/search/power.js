// ViaPeak — Screen Wake Lock, Background Power Warning & OLED Power-Saving (Nivo 1)
import { searchState } from './state.js';

let powerLifecycleBound = false;

export async function syncWakeLock() {
  const want = globalThis.HikeMath.shouldHoldWakeLock({
    keepAwake: searchState.keepAwake,
    isVisible: document.visibilityState === 'visible',
    isRecording: !!searchState.rec,
    isNavigating: typeof navT !== 'undefined' && !!navT,
    isRouting: mode === 'route' || (typeof rPts !== 'undefined' && rPts.length > 0),
    isDownloading: typeof globalThis.offIsDownloading === 'function' && globalThis.offIsDownloading()
  });
  if (!navigator.wakeLock) return;
  if (want) {
    if (searchState.wake) return;
    try {
      const s = await navigator.wakeLock.request('screen');
      searchState.wake = s;
      s.addEventListener('release', () => {
        if (searchState.wake === s) searchState.wake = null;
        if (document.visibilityState === 'visible') setTimeout(syncWakeLock, 300);
      });
    } catch (e) {}
  } else if (searchState.wake) {
    try { await searchState.wake.release(); } catch (e) {}
    searchState.wake = null;
  }
}

export function toggleKeepAwake() {
  searchState.keepAwake = !searchState.keepAwake;
  try { localStorage.setItem('hike_awake', searchState.keepAwake ? '1' : '0'); } catch (e) {}
  syncWakeLock();
}

export function playPowerWarn() {
  try {
    if (navigator.vibrate) navigator.vibrate([240, 90, 240, 90, 320]);
    unlockTick();
    if (!tickCtx) return;
    const t0 = tickCtx.currentTime;
    const tone = (freq, off, dur) => {
      const o = tickCtx.createOscillator(), g = tickCtx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(freq, t0 + off);
      g.gain.setValueAtTime(0.0001, t0 + off);
      g.gain.linearRampToValueAtTime(0.20, t0 + off + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + off + dur);
      o.connect(g);
      g.connect(tickCtx.destination);
      o.start(t0 + off);
      o.stop(t0 + off + dur + 0.015);
    };
    tone(980, 0, 0.14);
    tone(700, 0.16, 0.14);
    tone(460, 0.32, 0.22);
  } catch (e) {}
}

export function showPowerLockWarning() {
  const isRec = !!(searchState.rec && !searchState.rec.paused);
  const isNav = typeof navT !== 'undefined' && !!navT;
  if (!isRec && !isNav) return;
  if (searchState.oledOn) gOledToggle(false);
  if (typeof gMenuClose === 'function') gMenuClose();
  const what = isRec && isNav
    ? 'snimanje rute i zvučno navođenje'
    : isRec ? 'GPS snimanje rute (dosadašnji dio je sačuvan)' : 'GPS praćenje rute i zvuk skretanja';
  const tip = (typeof gTouchMode !== 'undefined' && gTouchMode)
    ? 'Za nošenje u džepu bez prekida koristi <b>🌙 OLED</b> dugme umjesto power tipke.'
    : 'Za nošenje u džepu bez prekida <b>drži NAZAD (OLED)</b> umjesto power tipke.';
  sheet(
    '<b>⚠ Upozorenje: ekran je ugašen</b>' +
    '<div class="pwWarnBox">Gašenjem ekrana na power tipku sistem pauzira ' + what + '.<small>' + tip + '</small></div>' +
    '<div class="row">' +
    '<button onclick="sheet();gOledToggle(true,true)">🌙 Uključi OLED</button>' +
    '<button class="gray" onclick="sheet();if(typeof gUpdateCross===\'function\')gUpdateCross();if(typeof gTickHud===\'function\')gTickHud()">U redu, nastavi</button>' +
    '</div>'
  );
}

export function handleAppHiddenWarn() {
  if (searchState.rec && searchState.rec.pts && searchState.rec.pts.length) {
    searchState.recLastSaveT = Date.now();
    try { dbSet('tracks', 'cur', searchState.rec); } catch (e) {}
  }
  const shouldWarn = globalThis.HikeMath.shouldWarnOnBackground({
    isHidden: document.visibilityState === 'hidden',
    isRecording: !!searchState.rec,
    isRecPaused: !!(searchState.rec && searchState.rec.paused),
    isNavigating: typeof navT !== 'undefined' && !!navT
  });
  if (!shouldWarn) return;
  searchState.bgWarnPending = true;
  searchState.bgWarnAt = Date.now();
  playPowerWarn();
  showPowerLockWarning();
}

export function toggleAutoOled() {
  searchState.autoOled = !searchState.autoOled;
  try { localStorage.setItem('hike_autoOled', searchState.autoOled ? '1' : '0'); } catch (e) {}
  searchState.lastActAt = Date.now();
}

export function gOledToggle(on, manual = false) {
  const wasOn = searchState.oledOn;
  searchState.oledOn = on == null ? !searchState.oledOn : !!on;
  searchState.oledTapT = 0;
  if (searchState.oledOn && !wasOn) searchState.oledOpenAt = Date.now();
  const el = $('gOled');
  if (el) el.classList.toggle('on', searchState.oledOn);
  if (!searchState.oledOn && wasOn) searchState.lastActAt = Date.now();
  if (searchState.oledOn && manual && typeof gBeep === 'function') gBeep(true);
  if (searchState.oledOn && typeof gTickHud === 'function') gTickHud();
}

export function initPowerLifecycle() {
  if (powerLifecycleBound) return;
  powerLifecycleBound = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      if (typeof gpsWasHidden !== 'undefined') gpsWasHidden = true;
      handleAppHiddenWarn();
    } else if (document.visibilityState === 'visible') {
      searchState.lastActAt = Date.now();
      syncWakeLock();
      if (typeof maybeRestartWatch === 'function') maybeRestartWatch('resume');
      if (searchState.bgWarnPending) {
        searchState.bgWarnPending = false;
        showPowerLockWarning();
        if (Date.now() - searchState.bgWarnAt > 2500) playPowerWarn();
      }
    }
  });
  window.addEventListener('pageshow', () => {
    if (typeof maybeRestartWatch === 'function') maybeRestartWatch('resume');
  });
  ['pointerdown', 'keydown', 'touchstart'].forEach(ev => window.addEventListener(ev, () => {
    searchState.lastActAt = Date.now();
    if (typeof tickCtx !== 'undefined' && !tickCtx && typeof unlockTick === 'function') unlockTick();
    if (!searchState.wake) syncWakeLock();
  }, { passive: true }));
  const gOledEl = $('gOled');
  if (gOledEl) {
    gOledEl.addEventListener('click', () => {
      const now = Date.now();
      if (now - searchState.oledOpenAt < 350) return;
      if (searchState.oledTapT && now - searchState.oledTapT < 450) { gOledToggle(false); gBeep(true); return; }
      searchState.oledTapT = now;
    });
  }
  setTimeout(syncWakeLock, 0);
}
