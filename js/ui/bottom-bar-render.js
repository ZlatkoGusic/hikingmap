// ViaPeak Field — Icon-Only Contextual Bottom Bar HTML Renderer (Level 2, Split-before-touch)
import { t } from '../core/i18n.js';

const SVG_BACK = '<svg class="uiIco vp-ctx-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5"/><path d="m11 6-6 6 6 6"/></svg>';
const SVG_MAP = '<svg class="uiIco vp-ctx-ico" viewBox="0 0 24 24" aria-hidden="true"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21 3 6"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg>';
const SVG_UNDO = '<svg class="uiIco vp-ctx-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>';
const SVG_PLUS = '<svg class="uiIco vp-ctx-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
const SVG_CHECK = '<svg class="uiIco vp-ctx-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.8 12.6l4.7 4.7L19.4 7.2"/></svg>';

function escAttr(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function buildCtxHtml(ctx) {
  const backAria = escAttr(t('shell.ctxBack'));
  const mapAria = escAttr(t('shell.ctxMap'));
  if (ctx.mode === 'panel-l1') {
    return '<button type="button" class="vp-ctx-btn is-full" data-ctx-act="back" aria-label="' + backAria + '" title="' + backAria + '">' +
      SVG_BACK + '</button>';
  }
  if (ctx.mode === 'panel-l2') {
    return '<button type="button" class="vp-ctx-btn" data-ctx-act="back" aria-label="' + backAria + '" title="' + backAria + '">' +
      SVG_BACK + '</button>' +
      '<button type="button" class="vp-ctx-btn" data-ctx-act="map" aria-label="' + mapAria + '" title="' + mapAria + '">' +
      SVG_MAP + '</button>';
  }
  if (ctx.mode === 'tool') {
    const cells = [];
    if (ctx.primaryAct && ctx.primaryKey) {
      const ico = ctx.primaryIcon === 'check' ? SVG_CHECK : SVG_PLUS;
      const priAria = escAttr(t(ctx.primaryKey));
      cells.push(
        '<button type="button" class="vp-ctx-btn is-primary" data-ctx-act="primary" aria-label="' + priAria + '" title="' + priAria + '">' +
        ico + '</button>'
      );
    }
    const smartAria = escAttr(ctx.canUndo ? t('shell.ctxUndoHoldExit') : t('shell.ctxExit'));
    const smartCls = 'vp-ctx-btn is-smart-undo' + (ctx.canUndo ? '' : ' is-exit-next') + (cells.length === 0 ? ' is-full' : '');
    cells.push(
      '<button type="button" class="' + smartCls + '" data-ctx-act="smart-undo" data-can-undo="' + (ctx.canUndo ? '1' : '0') + '" aria-label="' + smartAria + '" title="' + smartAria + '">' +
      SVG_UNDO + '</button>'
    );
    return cells.join('');
  }
  return '';
}
