// ViaPeak — Dirty-checked HUD Top Bar & Status Strip DOM writers (Level 1)
// Prevents redundant DOM mutations and querySelectorAll scans during 90 Hz map pan/zoom frames.

let _lastClk = null;
let _lastAlt = null;
let _lastHdg = null;
let _lastBars = -1;
let _lastGps = null;
let _sigBars = null;

let _lastStDisplay = null;
let _lastStRec = null;
let _lastStTag = null;
let _lastStTxt = null;

export function setTextIfChanged(el, text) {
  if (el && el.textContent !== text) el.textContent = text;
}

export function setDisplayIfChanged(el, disp) {
  if (el && el.style.display !== disp) el.style.display = disp;
}

export function syncHudTopBar(clk, altText, hdgText, bars, gpsText) {
  if (clk !== _lastClk) {
    _lastClk = clk;
    const el = $('gClk');
    if (el) el.textContent = clk;
  }
  if (altText !== _lastAlt) {
    _lastAlt = altText;
    const el = $('gAlt');
    if (el) el.textContent = altText;
  }
  if (hdgText !== _lastHdg) {
    _lastHdg = hdgText;
    const el = $('gHdgTop');
    if (el) el.textContent = hdgText;
  }
  if (bars !== _lastBars) {
    _lastBars = bars;
    if (!_sigBars) {
      const sigEl = $('gSig');
      if (sigEl) _sigBars = Array.from(sigEl.querySelectorAll('i'));
    }
    if (_sigBars) {
      for (let i = 0; i < _sigBars.length; i++) _sigBars[i].classList.toggle('on', i < bars);
    }
  }
  if (gpsText !== _lastGps) {
    _lastGps = gpsText;
    const el = $('gGpsTxt');
    if (el) el.textContent = gpsText;
  }
}

export function syncHudStatusStrip(st, tag, txt, { visible, recClass, navStopVisible, navStopOnly, tagText, tagKey, bodyText }) {
  if (!st) return;
  const disp = visible ? 'flex' : 'none';
  if (disp !== _lastStDisplay || st.style.display !== disp) {
    _lastStDisplay = disp;
    st.style.display = disp;
  }
  const stopBtn = $('gStatNavStop');
  const showStop = Boolean(visible && navStopVisible);
  if (stopBtn && stopBtn.hidden !== !showStop) stopBtn.hidden = !showStop;
  st.classList.toggle('has-nav-stop', showStop);
  st.classList.toggle('vp-nav-stop-only', Boolean(showStop && navStopOnly));
  if (!visible) return;
  const isRec = !!recClass;
  if (isRec !== _lastStRec) {
    _lastStRec = isRec;
    st.classList.toggle('rec', isRec);
  }
  if (tag) {
    const nextKey = tagKey || '';
    if (tag.dataset.tagKey !== nextKey) tag.dataset.tagKey = nextKey;
    if (tagText !== _lastStTag) {
      _lastStTag = tagText;
      tag.textContent = tagText;
    }
  }
  if (txt && bodyText !== _lastStTxt) {
    _lastStTxt = bodyText;
    txt.textContent = bodyText;
  }
}
