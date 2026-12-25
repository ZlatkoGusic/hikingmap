// ViaPeak — Universal 2D Spatial D-Pad Navigation for .vp-card in g-glove (<= 160 lines)
import { uiState, isIpOpen } from './state.js';

const ROW_TOLERANCE_PX = 14;
let anchorX = null;
let lastStageKey = '';

export function resetGloveSpatialAnchor(stageKey = '') {
  anchorX = null;
  lastStageKey = String(stageKey || '');
}

export function isSpatialNavCardOpen() {
  if (typeof document === 'undefined') return null;
  const ip = typeof $ === 'function' ? $('ip') : document.getElementById('ip');
  const info = typeof $ === 'function' ? $('info') : document.getElementById('info');
  if (!ip || !info || !isIpOpen(ip) || !ip.classList.contains('vp-host')) return null;
  const rtCard = info.querySelector('.vp-card[data-vp-tool="route-to"]');
  if (rtCard) return rtCard;
  const mkCard = info.querySelector('.vp-card[data-vp-tool="marker"]:not([data-vp-stage="relocate"])');
  if (mkCard) return mkCard;
  const anavCard = info.querySelector('.vp-card[data-vp-tool="active-nav"]');
  if (anavCard && (ip.classList.contains('vp-expanded') || anavCard.querySelector('.vp-anav-confirm:not([hidden]), .vp-anav-off:not([hidden]), .vp-anav-arrived:not([hidden])'))) return anavCard;
  if (!ip.classList.contains('vp-expanded')) return null;
  return info.querySelector('.vp-card[data-vp-tool="marker"], .vp-card[data-vp-tool="point-info"], .vp-card[data-vp-tool="bearing"], .vp-card[data-vp-tool="route-plan"], .vp-card[data-vp-tool="radius"], .vp-card[data-vp-tool="measure"], .vp-card[data-vp-tool="return-zone"], .vp-card[data-vp-tool="active-nav"]') || null;
}

export function getSpatialFocusableItems(container) {
  if (!container || typeof container.querySelectorAll !== 'function') return [];
  const tool = container.getAttribute ? container.getAttribute('data-vp-tool') : '';
  const sel = tool === 'route-to'
    ? 'button:not(.vp-head), button.vp-rt-head'
    : (tool === 'marker' ? 'button:not(.vp-head), button.vp-mk-head' : 'button:not(.vp-head)');
  const raw = [...container.querySelectorAll(sel)];
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const el = raw[i];
    if (!el || el.disabled || el.hidden || el.offsetParent === null) continue;
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') continue;
    if (typeof getComputedStyle === 'function') {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    }
    const r = el.getBoundingClientRect();
    if (r && r.width > 0 && r.height > 0) out.push(el);
  }
  return out;
}

// Pure 2D visual-row grouping & D-pad step calculation (DOM-free for unit testing)
export function computeSpatialGridStep(entries, curIdx, dir, prevAnchorX = null, rowTolPx = ROW_TOLERANCE_PX) {
  if (!Array.isArray(entries) || !entries.length) {
    return { nextIdx: -1, nextAnchorX: prevAnchorX, rowCount: 0 };
  }
  const sorted = entries
    .map((e, idx) => ({ idx, cx: e.cx, cy: e.cy }))
    .sort((a, b) => (a.cy - b.cy) || (a.cx - b.cx));

  const rows = [];
  for (let i = 0; i < sorted.length; i++) {
    const item = sorted[i];
    const last = rows[rows.length - 1];
    if (!last || Math.abs(item.cy - last.meanCy) > rowTolPx) {
      rows.push({ items: [item], sumCy: item.cy, meanCy: item.cy });
    } else {
      last.items.push(item);
      last.sumCy += item.cy;
      last.meanCy = last.sumCy / last.items.length;
    }
  }
  for (let r = 0; r < rows.length; r++) rows[r].items.sort((a, b) => a.cx - b.cx);

  let curRow = 0;
  let curCol = 0;
  outer: for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < rows[r].items.length; c++) {
      if (rows[r].items[c].idx === curIdx) { curRow = r; curCol = c; break outer; }
    }
  }

  const curItem = rows[curRow].items[curCol];
  if (dir === 'left' || dir === 'right') {
    const rowItems = rows[curRow].items;
    if (rowItems.length < 2) return { nextIdx: curItem.idx, nextAnchorX: curItem.cx, rowCount: rows.length };
    const delta = dir === 'right' ? 1 : -1;
    const nextItem = rowItems[(curCol + delta + rowItems.length) % rowItems.length];
    return { nextIdx: nextItem.idx, nextAnchorX: nextItem.cx, rowCount: rows.length };
  }

  if (dir === 'up' || dir === 'down') {
    const targetAnchorX = Number.isFinite(prevAnchorX) ? prevAnchorX : curItem.cx;
    if (rows.length < 2) return { nextIdx: curItem.idx, nextAnchorX: targetAnchorX, rowCount: rows.length };
    const delta = dir === 'down' ? 1 : -1;
    const targetRow = rows[(curRow + delta + rows.length) % rows.length].items;
    let best = targetRow[0];
    let bestDist = Math.abs(best.cx - targetAnchorX);
    for (let c = 1; c < targetRow.length; c++) {
      const cand = targetRow[c];
      const dist = Math.abs(cand.cx - targetAnchorX);
      if (dist < bestDist - 0.5 || (Math.abs(dist - bestDist) <= 0.5 && cand.cx < best.cx)) {
        best = cand;
        bestDist = dist;
      }
    }
    return { nextIdx: best.idx, nextAnchorX: targetAnchorX, rowCount: rows.length };
  }

  return { nextIdx: curItem.idx, nextAnchorX: prevAnchorX, rowCount: rows.length };
}

function applySpatialFocus(items, idx) {
  for (let i = 0; i < items.length; i++) items[i].classList.toggle('gFocus', i === idx);
  uiState.gSheetIdx = idx;
  if (typeof gRouteKeepFocus !== 'undefined') gRouteKeepFocus = idx;
  const target = items[idx];
  const body = target && target.closest ? target.closest('.vp-body') : null;
  if (target && body && body.scrollHeight > body.clientHeight + 2 && typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ block: 'nearest' });
  }
}

export function stepGloveSpatialNav(container, dir) {
  const items = getSpatialFocusableItems(container);
  if (!items.length) return false;
  let curIdx = items.findIndex(el => el.classList.contains('gFocus'));
  if (curIdx < 0) curIdx = (uiState.gSheetIdx >= 0 && uiState.gSheetIdx < items.length) ? uiState.gSheetIdx : 0;
  const entries = items.map(el => {
    const r = el.getBoundingClientRect();
    return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
  });
  const res = computeSpatialGridStep(entries, curIdx, dir, anchorX, ROW_TOLERANCE_PX);
  if (res.nextIdx < 0) return false;
  anchorX = res.nextAnchorX;
  applySpatialFocus(items, res.nextIdx);
  return true;
}

export function restoreGloveSpatialFocus(container, attrName, attrVal, stageKey = '') {
  const items = getSpatialFocusableItems(container);
  if (!items.length) return;
  const keyStr = String(stageKey || '');
  const stageChanged = keyStr !== lastStageKey;
  if (stageChanged) { lastStageKey = keyStr; anchorX = null; }
  let nextIdx = -1;
  if (!stageChanged && attrName && attrVal) {
    for (let i = 0; i < items.length; i++) {
      if (items[i].getAttribute(attrName) === attrVal) { nextIdx = i; break; }
    }
  }
  if (nextIdx < 0) nextIdx = 0;
  applySpatialFocus(items, nextIdx);
  const r = items[nextIdx].getBoundingClientRect();
  if (r && r.width > 0) anchorX = r.left + r.width / 2;
}
