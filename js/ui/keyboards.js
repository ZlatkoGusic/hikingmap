// ViaPeak — Glove Virtual Keyboards (Marker, Rename, Search) & Search Panel Open/Close (Level 3)
import {
  uiState,
  gKbdRows,
  gKbdCols,
  gBeep,
  gSrItems,
  gQuickCatBtns,
  gSheetHighlight
} from './state.js';
import { gUpdateCross } from './hud-bar.js';
import { gMenuClose } from './hud.js';

let _init = false;

export function initKeyboardObservers() {
  if (_init) return;
  _init = true;
  new MutationObserver(() => {
    if ($('sb').classList.contains('g-open')) {
      gKbdRender();
      if (!uiState.gTouchMode && uiState.gSearchZone === 'sr') gSheetHighlight(0);
    }
  }).observe($('sr'), { childList: true });
}

export function gMkKbdTap(r, c) { uiState.gMkKr = r; uiState.gMkKc = c; gBeep(true); gMkKbdPress(); gMkKbdRender(); }

export function gMkKbdRender() {
  const el = $('gMkKbd'); if (!el) return;
  el.classList.toggle('on', uiState.gMkKbdOn);
  if (!uiState.gMkKbdOn) return;
  let out = '';
  for (let r = 0; r < gKbdRows.length; r++) {
    for (let c = 0; c < gKbdCols; c++) {
      let ch = gKbdRows[r][c];
      const lbl = ch === 'GO' ? 'OK✓' : ch;
      const isAct = ch.length > 1 || ch === '␣' || ch === '⌫';
      const sel = r === uiState.gMkKr && c === uiState.gMkKc;
      out += '<i class="' + (isAct ? 'act ' : '') + (sel ? 'kSel' : '') + '" onclick="gMkKbdTap(' + r + ',' + c + ')">' + lbl + '</i>';
    }
  }
  el.innerHTML = out;
}

export function gMkKbdToggle(on) {
  if (uiState.gTouchMode) { const inp = $('mkN'); if (inp) { inp.removeAttribute('readonly'); inp.removeAttribute('inputmode'); inp.focus(); } return; }
  uiState.gMkKbdOn = on == null ? !uiState.gMkKbdOn : !!on;
  if (uiState.gMkKbdOn) { uiState.gMkKr = 0; uiState.gMkKc = 0; document.querySelectorAll('.gFocus').forEach(el => el.classList.remove('gFocus')); }
  gMkKbdRender();
  if (!uiState.gMkKbdOn) gSheetHighlight(0);
}

export function gMkKbdPress() {
  const ch = gKbdRows[uiState.gMkKr][uiState.gMkKc], inp = $('mkN'); if (!inp) return;
  if (ch === '⌫') inp.value = inp.value.slice(0, -1);
  else if (ch === 'CLR') inp.value = '';
  else if (ch === '␣') inp.value += ' ';
  else if (ch === 'GO') { gMkKbdToggle(false); return; }
  else inp.value += ch;
}

export function gRenKbdTap(r, c) { gRenKr = r; gRenKc = c; gBeep(true); gRenKbdPress(); gRenKbdRender(); }

export function gRenKbdRender() {
  const el = $('gRenKbd'); if (!el) return;
  el.classList.toggle('on', gRenKbdOn);
  if (!gRenKbdOn) return;
  let out = '';
  for (let r = 0; r < gKbdRows.length; r++) {
    for (let c = 0; c < gKbdCols; c++) {
      let ch = gKbdRows[r][c];
      const lbl = ch === 'GO' ? 'OK✓' : ch;
      const isAct = ch.length > 1 || ch === '␣' || ch === '⌫';
      const sel = r === gRenKr && c === gRenKc;
      out += '<i class="' + (isAct ? 'act ' : '') + (sel ? 'kSel' : '') + '" onclick="gRenKbdTap(' + r + ',' + c + ')">' + lbl + '</i>';
    }
  }
  el.innerHTML = out;
}

export function gRenKbdToggle(on) {
  if (uiState.gTouchMode) { const inp = $('renN'); if (inp) { inp.removeAttribute('readonly'); inp.removeAttribute('inputmode'); inp.focus(); } return; }
  gRenKbdOn = on == null ? !gRenKbdOn : !!on;
  if (gRenKbdOn) { gRenKr = 0; gRenKc = 0; document.querySelectorAll('.gFocus').forEach(el => el.classList.remove('gFocus')); }
  gRenKbdRender();
  if (!gRenKbdOn) gSheetHighlight(0);
}

export function gRenKbdPress() {
  const ch = gKbdRows[gRenKr][gRenKc], inp = $('renN'); if (!inp) return;
  if (ch === '⌫') inp.value = inp.value.slice(0, -1);
  else if (ch === 'CLR') inp.value = '';
  else if (ch === '␣') inp.value += ' ';
  else if (ch === 'GO') { gRenKbdToggle(false); return; }
  else inp.value += ch;
}

export function gSearchRenderFocus() {
  const btns = gQuickCatBtns();
  const qc = $('gQuickCats');
  if (qc) qc.classList.toggle('dim', !uiState.gTouchMode && uiState.gSearchZone !== 'cats');
  btns.forEach((b, i) => {
    const sel = !uiState.gTouchMode && uiState.gSearchZone === 'cats' && i === uiState.gCatIdx;
    b.classList.toggle('gCatSel', sel);
    b.classList.toggle('catOn', !!uiState.gActiveQuickCat && b.dataset.term === uiState.gActiveQuickCat);
    if (sel && b.scrollIntoView) b.scrollIntoView({ block: 'nearest' });
  });
  uiState.gKbdOn = !uiState.gTouchMode && uiState.gSearchZone === 'kbd';
  $('sb').classList.toggle('kbd-active', uiState.gKbdOn);
  const kbd = $('gKbd');
  if (kbd) kbd.classList.toggle('folded', !uiState.gTouchMode && uiState.gSearchZone === 'sr');
  gKbdRender();
  const hint = $('gSbHint');
  if (hint && !uiState.gTouchMode) {
    if (uiState.gSearchZone === 'kbd') hint.innerHTML = '<span>Upiši mjesto · OK Slovo</span><span>▼ Kategorije</span>';
    else if (uiState.gSearchZone === 'cats') hint.innerHTML = '<span>D-pad Kategorija · OK Traži</span><span>▲ Tast. · ▼ Rez.</span>';
    else hint.innerHTML = '<span>▲▼ Izaberi · OK Idi</span><span>NAZAD Nazad</span>';
  }
  if (!uiState.gTouchMode && uiState.gSearchZone === 'sr') {
    gSheetHighlight(0);
  } else {
    $('sr').querySelectorAll('.gFocus').forEach(el => el.classList.remove('gFocus'));
  }
}

export function gEnterSr(fromZone) {
  const res = gSrItems(); if (!res.length) return false;
  $('sr').scrollTop = 0;
  uiState.gSearchPrevZone = fromZone === 'cats' ? 'cats' : 'kbd';
  uiState.gSearchZone = 'sr'; uiState.gSheetIdx = 0;
  gSearchRenderFocus();
  return true;
}

export function gKbdTap(r, c) { uiState.gSearchZone = 'kbd'; uiState.gKr = r; uiState.gKc = c; gBeep(true); gKbdPress(); gSearchRenderFocus(); }

export function gKbdRender() {
  const el = $('gKbd'); if (!el) return;
  el.classList.toggle('dim', !uiState.gKbdOn);
  const hasRes = gSrItems().length > 0;
  let out = '';
  for (let r = 0; r < gKbdRows.length; r++) {
    for (let c = 0; c < gKbdCols; c++) {
      let ch = gKbdRows[r][c];
      const lbl = (ch === 'GO' && hasRes) ? '↓REZ' : ch;
      const isAct = ch.length > 1 || ch === '␣' || ch === '⌫';
      const sel = uiState.gKbdOn && r === uiState.gKr && c === uiState.gKc;
      out += '<i class="' + (isAct ? 'act ' : '') + (sel ? 'kSel' : '') + '" onclick="gKbdTap(' + r + ',' + c + ')">' + lbl + '</i>';
    }
  }
  el.innerHTML = out;
}

export function gOpenSearch() {
  if (calOn) calToggle(false);
  if (($('gMenu') && $('gMenu').classList.contains('on')) || uiState.gAccountOpen) gMenuClose();
  sheet();
  info.innerHTML = ''; prof.style.display = 'none'; $('ip').style.display = 'none'; $('ip').classList.remove('route-dock');
  const sb = $('sb');
  sb.style.display = 'flex'; sb.classList.add('g-open');
  uiState.gSearchZone = uiState.gTouchMode ? 'sr' : 'kbd';
  uiState.gSearchPrevZone = 'kbd';
  uiState.gCatIdx = 0; uiState.gKr = 0; uiState.gKc = 0; uiState.gSheetIdx = 0; uiState.gActiveQuickCat = '';
  if ($('q').value.trim().length < 2) renderQuickSuggest();
  syncSearchClearBtn();
  gSearchRenderFocus();
  if (uiState.gTouchMode) {
    setTimeout(() => { try { $('q').focus(); } catch (e) {} }, 40);
  }
  gUpdateCross();
}

export function gCloseSearch() {
  $('sb').classList.remove('g-open');
  uiState.gActiveQuickCat = '';
  closeSearch();
  if (map && typeof map.invalidateSize === 'function') map.invalidateSize();
  gUpdateCross();
}

export function gKbdPress() {
  const ch = gKbdRows[uiState.gKr][uiState.gKc], q = $('q');
  if (ch === '⌫') { q.value = q.value.slice(0, -1); uiState.gActiveQuickCat = ''; syncSearchClearBtn(); }
  else if (ch === 'CLR') { q.value = ''; uiState.gActiveQuickCat = ''; syncSearchClearBtn(); renderQuickSuggest(); gSearchRenderFocus(); return; }
  else if (ch === '␣') { q.value += ' '; uiState.gActiveQuickCat = ''; syncSearchClearBtn(); }
  else if (ch === 'GO') {
    if (gEnterSr('kbd')) return;
    clearTimeout(tPh);
    runSearch(q.value, true);
    setTimeout(() => gEnterSr('kbd'), 400);
    return;
  } else { q.value += ch; uiState.gActiveQuickCat = ''; }
  clearTimeout(tPh);
  tPh = setTimeout(() => runSearch(q.value, false), 220);
}
