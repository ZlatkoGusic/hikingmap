// ViaPeak — Dirty-checked HUD Top Bar, OLED Overlay & Status Strip DOM writers (Level 1)
// Prevents redundant DOM mutations and querySelectorAll scans during 90 Hz map pan/zoom frames.
import { t } from '../core/i18n.js';

let _lastClk = null;
let _lastAlt = null;
let _lastHdg = null;
let _lastBars = -1;
let _lastGps = null;
let _sigBars = null;

let _lastOledClk = null;
let _lastOledIcoKey = null;
let _lastOledTag = null;
let _lastOledStat = null;

let _lastStDisplay = null;
let _lastStRec = null;
let _lastStOled = null;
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

export function syncOledOverlay(clk) {
  if (clk !== _lastOledClk) {
    _lastOledClk = clk;
    setTextIfChanged($('gOledClk'), clk);
  }
  const oIco = $('gOledIco');
  let icoKey = 'none', icoHtml = '', showIco = false, oTag = '', oStat = '';
  if (navT && navT.rt) {
    const off = navT.lastSnap && navT.lastSnap.d > 45;
    const nt = navT.lastTurn;
    const remTxt = navT.lastSnap ? fmtD(navT.lastSnap.remD) : fmtD(navT.rt.totalD);
    icoKey = nt ? (nt.type + ':' + (nt.exitNo || 0) + ':' + (nt.exitAngleDeg || 0)) : 'finish';
    showIco = true;
    if (icoKey !== _lastOledIcoKey) icoHtml = nt ? turnSvg(nt.type, nt.exitNo, nt.exitAngleDeg) : turnSvg('finish', 0);
    oTag = off ? t('hud.oledOffTrail', { dist: Math.round(navT.lastSnap.d) }) : t('hud.oledNavActive');
    oStat = nt && nt.idx >= 0
      ? nt.label + ' · ' + HikeMath.fmtTurnDist(nt.distM) + ' · ' + t('hud.oledGoalShort', { dist: remTxt })
      : t('hud.oledToGoal', { dist: remTxt });
  } else if (navT && navT.ll) {
    icoKey = 'finish';
    showIco = true;
    if (icoKey !== _lastOledIcoKey) icoHtml = turnSvg('finish', 0);
    oTag = t('hud.oledNavPoint');
    oStat = (me ? fmtD(dist(me, navT.ll)) + ' · ' : '') + (navT.name || t('hud.oledGoalFallback'));
  } else {
    oTag = rec ? (rec.paused ? t('hud.oledRecPaused') : t('hud.oledRecActive')) : t('hud.oledSaver');
    oStat = rec ? fmtD(stats(rec.pts).d) + ' · ' + fmtT(recElapsed()) : (meAlt != null ? t('hud.oledAlt', { alt: Math.round(meAlt) }) : '—');
  }
  if (oIco && icoKey !== _lastOledIcoKey) {
    _lastOledIcoKey = icoKey;
    oIco.innerHTML = icoHtml;
    oIco.classList.toggle('show', showIco);
  }
  if (oTag !== _lastOledTag) {
    _lastOledTag = oTag;
    setTextIfChanged($('gOledTag'), oTag);
  }
  if (oStat !== _lastOledStat) {
    _lastOledStat = oStat;
    setTextIfChanged($('gOledStat'), oStat);
  }
}

export function syncHudStatusStrip(st, tag, txt, { visible, hasOled, recClass, tagText, tagKey, bodyText }) {
  if (!st) return;
  if (hasOled !== _lastStOled) {
    _lastStOled = hasOled;
    st.classList.toggle('has-oled', !!hasOled);
  }
  const disp = visible ? 'flex' : 'none';
  if (disp !== _lastStDisplay || st.style.display !== disp) {
    _lastStDisplay = disp;
    st.style.display = disp;
  }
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
