// ViaPeak — PWA Installation & Native Mobile (Capacitor) Bridge
import { t } from '../core/i18n.js';

let deferredPrompt = null;
let installed = false;
let _init = false;

function isNative() {
  return !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
}

function isStandalone() {
  return !!(
    isNative() ||
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    window.navigator.standalone === true
  );
}

function isIOS() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export const HikePlatform = {
  get isNative() { return isNative(); },
  get isStandalone() { return installed || isStandalone(); },
  get isIOS() { return isIOS(); },
  get canPrompt() { return !!deferredPrompt; },
  get platform() {
    if (isNative() && window.Capacitor.getPlatform) return window.Capacitor.getPlatform();
    if (isIOS()) return 'ios-web';
    if (/android/i.test(navigator.userAgent || '')) return 'android-web';
    return 'web';
  },
  async promptInstall() {
    if (!deferredPrompt) return false;
    deferredPrompt.prompt();
    try {
      const res = await deferredPrompt.userChoice;
      if (res && res.outcome === 'accepted') {
        installed = true;
        deferredPrompt = null;
        return true;
      }
    } catch (e) {}
    return false;
  }
};

export function initPlatform({ onMenuRender } = {}) {
  if (_init) return;
  _init = true;
  installed = isStandalone();
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredPrompt = e;
    if (typeof gMenuOn !== 'undefined' && gMenuOn && typeof onMenuRender === 'function') onMenuRender();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    deferredPrompt = null;
    if (typeof gMenuOn !== 'undefined' && gMenuOn && typeof onMenuRender === 'function') onMenuRender();
  });
}

export async function gOpenInstallApp() {
  if (HikePlatform.canPrompt) {
    const ok = await HikePlatform.promptInstall();
    if (ok) return;
  }
  if (HikePlatform.isIOS) {
    sheet('<b>📲 ' + t('pwa.iosTitle') + '</b>' +
      '<div class="kv">' + t('pwa.iosStep1') + '<br>' + t('pwa.iosStep2') + '<br>' + t('pwa.iosStep3') + '</div>' +
      '<div class="row"><button onclick="sheet()">' + t('pwa.iosOk') + '</button></div>');
    return;
  }
  sheet('<b>📲 ' + t('pwa.webTitle') + '</b>' +
    '<div class="kv">' + t('pwa.webBody') + '</div>' +
    '<div class="row"><button onclick="sheet()">' + t('pwa.webOk') + '</button></div>');
}
