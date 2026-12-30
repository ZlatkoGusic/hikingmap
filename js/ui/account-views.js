// ViaPeak — Pure HTML Views for Touch Account / Profile / Settings / Privacy Sheet (Level 1)
import { uiState, gLayers } from './state.js';
import { HikePlatform } from './platform.js';
import { escHtml } from './account-profile.js';
import { isLogoutConfirmOpen, renderAccountAuthCard, renderAccountHeaderAvatar } from './account-auth-view.js';
import { renderAccountSyncStrip } from './account-sync-view.js';
import { t } from '../core/i18n.js';

const SVG_CHEV = '<svg class="uiIco sm" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
const SVG_BACK = '<svg class="uiIco sm" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>';

function ico(name, cls = '') {
  return typeof globalThis.gIco === 'function' ? globalThis.gIco(name, cls) : '';
}

function segBtn(attr, val, label, active) {
  return '<button type="button" class="vp-acc-seg' + (active ? ' on' : '') + '" ' +
    attr + '="' + escHtml(val) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
    escHtml(label) + '</button>';
}

function langBtn(val, label, active) {
  return '<button type="button" class="vp-acc-seg' + (active ? ' on' : '') + '" data-acc-act="set-lang" data-lang="' +
    escHtml(val) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' + escHtml(label) + '</button>';
}

function swRow(act, label, sub, checked) {
  return '<button type="button" class="vp-acc-row vp-acc-sw-row" data-acc-act="' + act + '" role="switch" aria-checked="' + (checked ? 'true' : 'false') + '">' +
    '<span class="vp-acc-row-txt"><b>' + escHtml(label) + '</b>' + (sub ? '<small>' + escHtml(sub) + '</small>' : '') + '</span>' +
    '<span class="vp-acc-switch' + (checked ? ' on' : '') + '" aria-hidden="true"><i></i></span>' +
  '</button>';
}

function navRow(act, label, sub, iconName = '') {
  return '<button type="button" class="vp-acc-row vp-acc-nav-row" data-acc-act="' + act + '">' +
    (iconName ? '<span class="vp-acc-row-ico" aria-hidden="true">' + ico(iconName, 'sm') + '</span>' : '') +
    '<span class="vp-acc-row-txt"><b>' + escHtml(label) + '</b>' + (sub ? '<small>' + escHtml(sub) + '</small>' : '') + '</span>' +
    '<span class="vp-acc-chev" aria-hidden="true">' + SVG_CHEV + '</span>' +
  '</button>';
}

function linkRow(href, label, sub, external = false) {
  const attrs = external ? ' target="_blank" rel="noopener"' : '';
  return '<a class="vp-acc-row vp-acc-nav-row" href="' + escHtml(href) + '"' + attrs + '>' +
    '<span class="vp-acc-row-txt"><b>' + escHtml(label) + '</b>' + (sub ? '<small>' + escHtml(sub) + '</small>' : '') + '</span>' +
    '<span class="vp-acc-chev" aria-hidden="true">' + SVG_CHEV + '</span>' +
  '</a>';
}

function renderActiveStrip(st) {
  const blocks = [];
  if (st.recInfo) {
    const r = st.recInfo;
    blocks.push(
      '<div class="vp-acc-act-card is-rec">' +
        '<div class="vp-acc-act-head"><span class="vp-acc-dot"></span><b>' + escHtml(r.paused ? t('acc.recPaused') : t('acc.recActive')) + '</b><small>' + escHtml(r.meta) + '</small></div>' +
        '<div class="vp-acc-act-btns">' +
          '<button type="button" class="vp-acc-pill is-danger" data-acc-act="rec-stop">' + escHtml(t('acc.recStop')) + '</button>' +
          '<button type="button" class="vp-acc-pill" data-acc-act="rec-pause">' + escHtml(r.paused ? t('acc.recResume') : t('acc.recPause')) + '</button>' +
          '<button type="button" class="vp-acc-pill" data-acc-act="rec-color"><span class="vp-acc-sw-dot" data-rec-hex="' + escHtml(r.hex) + '"></span>' + escHtml(r.colName) + '</button>' +
          '<button type="button" class="vp-acc-pill is-ghost" data-acc-act="rec-discard">' + escHtml(t('acc.recDiscard')) + '</button>' +
        '</div>' +
      '</div>'
    );
  }
  if (st.navTitle) {
    blocks.push(
      '<div class="vp-acc-act-card is-nav">' +
        '<div class="vp-acc-act-head"><b>' + escHtml(t('acc.navPrefix', { title: st.navTitle })) + '</b></div>' +
        '<button type="button" class="vp-acc-pill is-danger" data-acc-act="nav-stop">' + escHtml(t('acc.navStop')) + '</button>' +
      '</div>'
    );
  }
  if (st.toolLabel) {
    blocks.push(
      '<div class="vp-acc-act-card is-tool">' +
        '<div class="vp-acc-act-head"><b>' + escHtml(t('acc.toolPrefix', { tool: st.toolLabel })) + '</b></div>' +
        '<button type="button" class="vp-acc-pill is-danger" data-acc-act="tool-exit">' + escHtml(t('acc.toolClose')) + '</button>' +
      '</div>'
    );
  }
  return blocks.length ? '<div class="vp-acc-active">' + blocks.join('') + '</div>' : '';
}

export function renderAccountMain(st) {
  const p = st.profile;
  const authUser = st.auth && st.auth.authenticated ? st.auth.user : null;
  const rawName = p.name || (authUser && (authUser.name || authUser.email)) || '';
  const displayName = rawName ? escHtml(rawName) : escHtml(t('acc.localProfile'));
  const statStr = t('acc.stats', { routes: st.tracksCount, markers: st.markersCount, offline: st.offlineCount });
  const sosBadge = p.sosPhone ? '<span class="vp-acc-sos-ok">SOS ✓</span>' : '';
  const layerName = (gLayers[uiState.gLayIdx] && gLayers[uiState.gLayIdx].name) || t('layer.alptopo.name');
  const isNight = uiState.gThemeId === 'night';
  const isSun = uiState.gDispMode === 1;
  const fsOn = typeof globalThis.gIsFs === 'function' && globalThis.gIsFs();
  const canFs = typeof globalThis.gCanFs === 'function' && globalThis.gCanFs();
  const showInstall = !HikePlatform.isStandalone && !HikePlatform.isNative;
  const clearLbl = st.clearArmed ? t('acc.clearDrawConfirm') : t('acc.clearDraw');
  const langPref = st.langPref || 'auto';
  const langName = st.lang === 'bs' ? t('acc.langNameBs') : t('acc.langNameEn');
  const langSub = langPref === 'auto' ? t('acc.langSubAuto', { lang: langName }) : t('acc.langSubManual', { lang: langName });

  return (
    '<div class="vp-acc-hd">' +
      renderAccountHeaderAvatar(p, st.auth) +
      '<div class="vp-acc-id">' +
        '<div class="vp-acc-name-row"><b class="vp-acc-name">' + displayName + '</b>' + sosBadge + '</div>' +
        '<div class="vp-acc-stats">' + escHtml(statStr) + '</div>' +
      '</div>' +
      '<button type="button" class="vp-acc-edit-btn" data-acc-act="open-profile">' + escHtml(t('acc.edit')) + '</button>' +
    '</div>' +
    '<div class="vp-acc-body">' +
      renderAccountAuthCard(st.auth) +
      renderAccountSyncStrip(st.auth, isLogoutConfirmOpen()) +
      '<button type="button" class="vp-acc-plan-pill" data-acc-act="open-plan">' +
        '<span class="vp-acc-plan-dot" aria-hidden="true"></span>' +
        '<span class="vp-acc-plan-pill-txt">' + escHtml(st.entitlement && !st.entitlement.earlyAccess ? t('acc.planPillPaid') : t('acc.planPillEarly')) + '</span>' +
        '<span class="vp-acc-chev" aria-hidden="true">' + SVG_CHEV + '</span>' +
      '</button>' +
      renderActiveStrip(st) +
      '<div class="vp-acc-quick" role="group" aria-label="' + escHtml(t('acc.quickAria')) + '">' +
        '<button type="button" class="vp-acc-qbtn' + (st.recInfo ? ' is-rec' : '') + '" data-acc-act="quick-rec">' +
          '<span class="vp-acc-qico">' + ico(st.recInfo ? 'stop' : 'record') + '</span><span>' + escHtml(st.recInfo ? t('acc.quickRecording') : t('acc.quickRecord')) + '</span>' +
        '</button>' +
        '<button type="button" class="vp-acc-qbtn" data-acc-act="quick-sun">' +
          '<span class="vp-acc-qico">' + ico('sunset') + '</span><span>' + escHtml(t('acc.quickSunset')) + '</span>' +
        '</button>' +
        '<button type="button" class="vp-acc-qbtn is-sos" data-acc-act="quick-sos">' +
          '<span class="vp-acc-qico">' + ico('alert') + '</span><span>' + escHtml(t('acc.quickSos')) + '</span>' +
        '</button>' +
      '</div>' +

      '<div class="vp-acc-sec">' + escHtml(t('acc.secDisplay')) + '</div>' +
      '<div class="vp-acc-group">' +
        '<div class="vp-acc-seg-col">' +
          '<div class="vp-acc-lbl-head"><span class="vp-acc-lbl">' + escHtml(t('acc.langLabel')) + '</span><small class="vp-acc-lbl-sub">' + escHtml(langSub) + '</small></div>' +
          '<div class="vp-acc-segs vp-acc-segs-3">' +
            langBtn('auto', t('acc.langAuto'), langPref === 'auto') +
            langBtn('en', t('acc.langEn'), langPref === 'en') +
            langBtn('bs', t('acc.langBs'), langPref === 'bs') +
          '</div>' +
        '</div>' +
        '<div class="vp-acc-seg-row"><span class="vp-acc-lbl">' + escHtml(t('acc.themeLabel')) + '</span><div class="vp-acc-segs">' +
          segBtn('data-acc-theme', 'day', t('acc.themeDay'), !isNight) + segBtn('data-acc-theme', 'night', t('acc.themeNight'), isNight) +
        '</div></div>' +
        '<div class="vp-acc-seg-row"><span class="vp-acc-lbl">' + escHtml(t('acc.sunLabel')) + '</span><div class="vp-acc-segs">' +
          segBtn('data-acc-disp', '0', t('acc.sunStd'), !isSun) + segBtn('data-acc-disp', '1', t('acc.sunHigh'), isSun) +
        '</div></div>' +
        navRow('open-layers', t('acc.layerLabel'), layerName) +
        navRow('open-offline', t('acc.offlineLabel'), st.offSub) +
      '</div>' +

      '<div class="vp-acc-sec">' + escHtml(t('acc.secNav')) + '</div>' +
      '<div class="vp-acc-group">' +
        '<div class="vp-acc-seg-col"><span class="vp-acc-lbl">' + escHtml(t('acc.rtProfLabel')) + '</span><div class="vp-acc-segs vp-acc-segs-3">' +
          segBtn('data-acc-rtprof', 'trail', t('acc.rtTrail'), st.rtProf === 'trail') +
          segBtn('data-acc-rtprof', 'foot', t('acc.rtFoot'), st.rtProf === 'foot') +
          segBtn('data-acc-rtprof', 'car', t('acc.rtCar'), st.rtProf === 'car') +
        '</div></div>' +
        '<div class="vp-acc-seg-col"><span class="vp-acc-lbl">' + escHtml(t('acc.paceLabel')) + ' <small>' + escHtml(t('acc.paceSub')) + '</small></span><div class="vp-acc-segs vp-acc-segs-4">' +
          segBtn('data-acc-pace', 'auto', t('acc.paceAuto'), st.paceMode === 'auto') +
          segBtn('data-acc-pace', 'easy', t('acc.paceEasy'), st.paceMode === 'easy') +
          segBtn('data-acc-pace', 'std', t('acc.paceStd'), st.paceMode === 'std') +
          segBtn('data-acc-pace', 'fast', t('acc.paceFast'), st.paceMode === 'fast') +
        '</div></div>' +
        swRow('toggle-autozoom', t('acc.autoZoom'), t('acc.autoZoomSub'), st.autoZoom) +
        swRow('toggle-navsound', t('acc.navSound'), t('acc.navSoundSub'), st.navSound) +
        swRow('toggle-travelplace', t('acc.travelPlace'), t('acc.travelPlaceSub'), st.travelPlace) +
        navRow('open-cal', t('acc.compassLabel'), st.compassSub) +
      '</div>' +

      '<div class="vp-acc-sec">' + escHtml(t('acc.secDevice')) + '</div>' +
      '<div class="vp-acc-group">' +
        '<div class="vp-acc-seg-row"><span class="vp-acc-lbl">' + escHtml(t('acc.ctrlLabel')) + '</span><div class="vp-acc-segs">' +
          segBtn('data-acc-touch', '1', t('acc.ctrlTouch'), uiState.gTouchMode) + segBtn('data-acc-touch', '0', t('acc.ctrlGlove'), !uiState.gTouchMode) +
        '</div></div>' +
        swRow('toggle-awake', t('acc.awake'), t('acc.awakeSub'), st.keepAwake) +
        swRow('toggle-fs', t('acc.fullscreen'), canFs ? t('acc.fsCan') : t('acc.fsIos'), fsOn) +
      '</div>' +

      '<div class="vp-acc-sec">' + escHtml(t('acc.secData')) + '</div>' +
      '<div class="vp-acc-group">' +
        '<div class="vp-acc-dual">' +
          '<button type="button" class="vp-acc-dbtn" data-acc-act="open-backup">' + ico('save', 'sm') + '<span>' + escHtml(t('acc.backup')) + '</span></button>' +
          '<button type="button" class="vp-acc-dbtn' + (st.clearArmed ? ' is-armed' : ' is-warn') + '" data-acc-act="clear-drawings">' + ico('eraser', 'sm') + '<span>' + escHtml(clearLbl) + '</span></button>' +
        '</div>' +
        navRow('open-privacy', t('acc.privacy'), t('acc.privacySub')) +
        (showInstall ? navRow('install-app', t('acc.install'), HikePlatform.canPrompt ? t('acc.installPrompt') : t('acc.installPwa')) : '') +
      '</div>' +
      '<div class="vp-acc-foot">ViaPeak · v179 · ' + escHtml(t('acc.earlyAccessShort')) + '</div>' +
    '</div>'
  );
}

export function renderAccountProfileView(profile, savedNote = false) {
  const back = escHtml(t('acc.back'));
  return (
    '<div class="vp-acc-subhd">' +
      '<button type="button" class="vp-acc-back" data-acc-act="back-main" aria-label="' + back + '">' + SVG_BACK + '<span>' + back + '</span></button>' +
      '<b>' + escHtml(t('acc.profTitle')) + '</b>' +
    '</div>' +
    '<div class="vp-acc-body">' +
      '<form class="vp-acc-form" data-acc-form="profile" novalidate>' +
        '<label class="vp-acc-field"><span>' + escHtml(t('acc.profName')) + '</span>' +
          '<input id="vpAccName" name="name" type="text" maxlength="32" autocomplete="nickname" placeholder="' + escHtml(t('acc.profNamePh')) + '" value="' + escHtml(profile.name) + '"></label>' +
        '<label class="vp-acc-field"><span>' + escHtml(t('acc.profSosName')) + '</span>' +
          '<input id="vpAccSosName" name="sosName" type="text" maxlength="32" autocomplete="off" placeholder="' + escHtml(t('acc.profSosNamePh')) + '" value="' + escHtml(profile.sosName) + '"></label>' +
        '<label class="vp-acc-field"><span>' + escHtml(t('acc.profSosPhone')) + '</span>' +
          '<input id="vpAccSosPhone" name="sosPhone" type="tel" inputmode="tel" maxlength="24" autocomplete="tel" placeholder="' + escHtml(t('acc.profSosPhonePh')) + '" value="' + escHtml(profile.sosPhone) + '"></label>' +
        '<p class="vp-acc-hint">' + escHtml(t('acc.profHint')) + '</p>' +
        (savedNote ? '<div class="vp-acc-ok-note">' + escHtml(t('acc.profSaved')) + '</div>' : '') +
        '<button type="submit" class="vp-acc-submit">' + escHtml(t('acc.profSaveBtn')) + '</button>' +
      '</form>' +
    '</div>'
  );
}

export function renderAccountPrivacyView(resetArmed = false, resetDone = false) {
  const back = escHtml(t('acc.back'));
  return (
    '<div class="vp-acc-subhd">' +
      '<button type="button" class="vp-acc-back" data-acc-act="back-main" aria-label="' + back + '">' + SVG_BACK + '<span>' + back + '</span></button>' +
      '<b>' + escHtml(t('acc.privTitle')) + '</b>' +
    '</div>' +
    '<div class="vp-acc-body">' +
      '<div class="vp-acc-priv-list">' +
        '<div class="vp-acc-priv-item"><b>' + escHtml(t('acc.privLocalTitle')) + '</b><p>' + escHtml(t('acc.privLocalBody')) + '</p></div>' +
        '<div class="vp-acc-priv-item"><b>' + escHtml(t('acc.privNoTrackTitle')) + '</b><p>' + escHtml(t('acc.privNoTrackBody')) + '</p></div>' +
        '<div class="vp-acc-priv-item"><b>' + escHtml(t('acc.privNetTitle')) + '</b><p>' + escHtml(t('acc.privNetBody')) + '</p></div>' +
        '<div class="vp-acc-priv-item"><b>' + escHtml(t('acc.privGpsTitle')) + '</b><p>' + escHtml(t('acc.privGpsBody')) + '</p></div>' +
      '</div>' +
      '<div class="vp-acc-sec">' + escHtml(t('acc.privLegalSec')) + '</div>' +
      '<div class="vp-acc-group">' +
        linkRow('/privacy', t('acc.privPolicyLink'), t('acc.privPolicySub'), true) +
        linkRow('/terms', t('acc.privTermsLink'), t('acc.privTermsSub'), true) +
        linkRow('mailto:support@viapeak.app', t('acc.privSupportLink'), t('acc.privSupportSub'), false) +
      '</div>' +
      '<div class="vp-acc-reset-box">' +
        '<b>' + escHtml(t('acc.privResetTitle')) + '</b>' +
        '<p>' + escHtml(t('acc.privResetBody')) + '</p>' +
        (resetDone ? '<div class="vp-acc-ok-note">' + escHtml(t('acc.privResetDone')) + '</div>' : '') +
        '<button type="button" class="vp-acc-reset-btn' + (resetArmed ? ' is-armed' : '') + '" data-acc-act="reset-settings">' +
          escHtml(resetArmed ? t('acc.privResetConfirm') : t('acc.privResetBtn')) +
        '</button>' +
      '</div>' +
    '</div>'
  );
}
