// ViaPeak UI — Hardware/Touch Deck button bindings (extracted 1:1 from js/app-ui.js)
import { uiState, gHaptic, gBeep } from './state.js';
import { gUpdateCross } from './hud-bar.js';
import { gTickHud, gMenuClose } from './hud.js';
import { gMenuRender } from './menu-core.js';

export function initDeckControls(gKey) {
  let repT = 0, repI = 0, lastTouch = 0;
  const stopRep = () => { clearTimeout(repT); clearInterval(repI); repT = 0; repI = 0; };
  document.querySelectorAll('#gDeck [data-k]').forEach(btn => {
    const k = btn.dataset.k, canRep = btn.dataset.rep === '1';
    if (!canRep) {
      if (k === 'ok') {
        let okT = 0, okLong = false, okBlockClickUntil = 0;
        const clearOk = () => {
          clearTimeout(okT); okT = 0;
          btn.classList.remove('hold');
          if (okLong) okBlockClickUntil = Math.max(okBlockClickUntil, Date.now() + 650);
        };
        const startOk = () => {
          clearTimeout(okT); okT = 0;
          okLong = false;
          btn.classList.add('hold');
          okT = setTimeout(() => {
            okLong = true; okT = 0;
            okBlockClickUntil = Date.now() + 1200;
            btn.classList.remove('hold');
            btn.classList.add('flash');
            setTimeout(() => btn.classList.remove('flash'), 240);
            gHaptic('ok'); calTick(true);
            gMenuClose(); sheet(); closeSearch();
            if (calOn) calToggle(false);
            if (mode) resetTools();
            uiState.gObjPick = false; pickCb = null; mode = null;
            info.innerHTML = ''; prof.style.display = 'none'; $('ip').classList.remove('route-dock');
            locGo(); gUpdateCross(); gTickHud();
          }, 550);
        };
        btn.addEventListener('pointerdown', e => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          e.stopPropagation();
          startOk();
        });
        btn.addEventListener('pointerup', clearOk);
        btn.addEventListener('pointercancel', clearOk);
        btn.addEventListener('pointerleave', clearOk);
        btn.addEventListener('contextmenu', e => e.preventDefault());
        btn.addEventListener('click', e => {
          e.stopPropagation();
          if (okLong || Date.now() < okBlockClickUntil) {
            e.preventDefault();
            okLong = false;
            return;
          }
          if (mapRot && !oriOn) compassListen();
          gKey(k);
        });
        return;
      }
      if (k === 'menu') {
        let mT = 0, mLong = false, mBlockClickUntil = 0;
        const clearM = () => {
          clearTimeout(mT); mT = 0;
          btn.classList.remove('hold');
          if (mLong) {
            mBlockClickUntil = Math.max(mBlockClickUntil, Date.now() + 650);
            if (mapRot && !oriOn) compassListen();
          }
        };
        const startM = () => {
          clearTimeout(mT); mT = 0; mLong = false;
          btn.classList.add('hold');
          mT = setTimeout(() => {
            mLong = true; mT = 0;
            mBlockClickUntil = Date.now() + 1200;
            btn.classList.remove('hold');
            btn.classList.add('flash');
            setTimeout(() => btn.classList.remove('flash'), 240);
            gHaptic('ok'); calTick(true);
            setMapRot(!mapRot);
            uiState.gRotHintUntil = Date.now() + 2400;
            if ($('gMenu').classList.contains('on')) gMenuRender();
            gTickHud();
          }, 500);
        };
        btn.addEventListener('pointerdown', e => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          e.stopPropagation();
          startM();
        });
        btn.addEventListener('pointerup', clearM);
        btn.addEventListener('pointercancel', clearM);
        btn.addEventListener('pointerleave', clearM);
        btn.addEventListener('contextmenu', e => e.preventDefault());
        btn.addEventListener('click', e => {
          e.stopPropagation();
          if (mLong || Date.now() < mBlockClickUntil) {
            e.preventDefault();
            mLong = false;
            return;
          }
          if (mapRot && !oriOn) compassListen();
          gKey(k);
        });
        return;
      }
      if (k === 'back') {
        let bT = 0, bLong = false, bBlockClickUntil = 0;
        const clearB = () => {
          clearTimeout(bT); bT = 0;
          btn.classList.remove('hold');
          if (bLong) bBlockClickUntil = Math.max(bBlockClickUntil, Date.now() + 650);
        };
        const startB = () => {
          clearTimeout(bT); bT = 0; bLong = false;
          btn.classList.add('hold');
          bT = setTimeout(() => {
            bLong = true; bT = 0;
            bBlockClickUntil = Date.now() + 1200;
            btn.classList.remove('hold');
            btn.classList.add('flash');
            setTimeout(() => btn.classList.remove('flash'), 240);
            gHaptic('ok'); calTick(true);
            gMenuClose(); sheet(); closeSearch();
            gOledToggle(!gOledOn, true);
          }, 500);
        };
        btn.addEventListener('pointerdown', e => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          e.stopPropagation();
          startB();
        });
        btn.addEventListener('pointerup', clearB);
        btn.addEventListener('pointercancel', clearB);
        btn.addEventListener('pointerleave', clearB);
        btn.addEventListener('contextmenu', e => e.preventDefault());
        btn.addEventListener('click', e => {
          e.stopPropagation();
          if (bLong || Date.now() < bBlockClickUntil) {
            e.preventDefault();
            bLong = false;
            return;
          }
          gKey(k);
        });
        return;
      }
      if (k === 'sos') {
        let sT = 0, sLong = false, sDown = false, sBlockUntil = 0;
        const cancelS = (showHint = false) => {
          clearTimeout(sT); sT = 0;
          btn.classList.remove('hold');
          if (sDown && !sLong && showHint) {
            gBeep(false);
            uiState.gSosHintUntil = Date.now() + 2600;
            gTickHud();
          }
          sDown = false;
          if (sLong) sBlockUntil = Math.max(sBlockUntil, Date.now() + 650);
        };
        const startS = () => {
          clearTimeout(sT); sT = 0; sLong = false; sDown = true;
          btn.classList.add('hold');
          uiState.gSosHintUntil = Date.now() + 1800;
          gTickHud();
          sT = setTimeout(() => {
            sLong = true; sDown = false; sT = 0;
            sBlockUntil = Date.now() + 1200;
            btn.classList.remove('hold');
            uiState.gSosHintUntil = 0;
            gKey('sos');
            gTickHud();
          }, 1000);
        };
        btn.addEventListener('pointerdown', e => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          e.stopPropagation();
          startS();
        });
        btn.addEventListener('pointerup', () => cancelS(true));
        btn.addEventListener('pointercancel', () => cancelS(false));
        btn.addEventListener('pointerleave', () => cancelS(false));
        btn.addEventListener('contextmenu', e => e.preventDefault());
        btn.addEventListener('click', e => {
          e.stopPropagation();
          e.preventDefault();
          if (sLong || Date.now() < sBlockUntil) { sLong = false; return; }
          if (Date.now() >= uiState.gSosHintUntil) {
            gBeep(false);
            uiState.gSosHintUntil = Date.now() + 2600;
            gTickHud();
          }
        });
        return;
      }
      btn.addEventListener('click', e => {
        e.stopPropagation();
        if (mapRot && !oriOn) compassListen();
        gKey(k);
      });
      return;
    }
    const startHold = () => {
      stopRep(); gKey(k);
      repT = setTimeout(() => { repI = setInterval(() => gKey(k, true), 115); }, 300);
    };
    btn.addEventListener('touchstart', e => {
      lastTouch = Date.now();
      e.preventDefault();
      startHold();
    }, { passive: false });
    btn.addEventListener('touchend', stopRep, { passive: true });
    btn.addEventListener('touchcancel', stopRep, { passive: true });
    btn.addEventListener('mousedown', e => {
      if (Date.now() - lastTouch < 700) return;
      e.preventDefault();
      startHold();
    });
    btn.addEventListener('mouseup', stopRep);
    btn.addEventListener('mouseleave', stopRep);
  });
}
