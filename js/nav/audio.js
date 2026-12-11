// ViaPeak — Navigation Audio (Web Audio ticks & turn beeps) & Turn/Lane SVG Icons
import { navState } from './state.js';

let navAudioBound = false;

export function unlockTick() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!navState.tickCtx) navState.tickCtx = new AC();
    if (navState.tickCtx.state === 'suspended') navState.tickCtx.resume().catch(() => {});
    return navState.tickCtx;
  } catch (e) { return null; }
}

export function initNavAudio() {
  if (navAudioBound) return;
  navAudioBound = true;
  addEventListener('pointerdown', () => { unlockTick(); }, { passive: true, once: true });
}

export function calTick(major) {
  try {
    const ctx = unlockTick(); if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(major ? 1550 : 1150, t);
    o.frequency.exponentialRampToValueAtTime(major ? 420 : 320, t + 0.014);
    g.gain.setValueAtTime(major ? 0.09 : 0.055, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.015);
    o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.016);
    if (navigator.vibrate) navigator.vibrate(major ? 7 : 3);
  } catch (e) {}
}

export function syncNavMuteUi() {
  const b = $('navMuteBtn'); if (!b) return;
  b.innerHTML = navState.navSoundOn
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.8 5.5a9 9 0 0 1 0 13"/></svg>'
    : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M22 9l-6 6M16 9l6 6"/></svg>';
  b.classList.toggle('muted', !navState.navSoundOn);
  b.dataset.sound = navState.navSoundOn ? 'on' : 'off';
  b.setAttribute('aria-label', navState.navSoundOn ? 'Zvuk skretanja uključen' : 'Zvuk skretanja utišan');
}

export function toggleNavSound() {
  navState.navSoundOn = !navState.navSoundOn;
  try { localStorage.setItem('hike_navSound', navState.navSoundOn ? '1' : '0'); } catch (e) {}
  syncNavMuteUi();
  if (navState.navSoundOn) playTurnBeep('pre');
}

export function playTurnBeep(kind) {
  const pat = HikeMath.getNavSoundPattern(kind);
  if (!pat) return;
  if (navigator.vibrate && pat.vibrate && (navState.navSoundOn || pat.vibrateWhenMuted)) {
    try { navigator.vibrate(pat.vibrate); } catch (e) {}
  }
  if (!navState.navSoundOn) return;
  try {
    const ctx = unlockTick(); if (!ctx) return;
    const fire = () => {
      try {
        const t0 = ctx.currentTime + 0.01;
        for (let i = 0; i < pat.tones.length; i++) {
          const tn = pat.tones[i];
          const o = ctx.createOscillator(), g = ctx.createGain();
          o.type = tn.type || 'triangle';
          o.frequency.setValueAtTime(tn.freq, t0 + tn.startOff);
          g.gain.setValueAtTime(0.0001, t0 + tn.startOff);
          g.gain.linearRampToValueAtTime(tn.gain, t0 + tn.startOff + 0.012);
          g.gain.exponentialRampToValueAtTime(0.0008, t0 + tn.startOff + tn.dur);
          o.connect(g); g.connect(ctx.destination);
          o.start(t0 + tn.startOff); o.stop(t0 + tn.startOff + tn.dur + 0.015);
        }
      } catch (e) {}
    };
    if (ctx.state === 'suspended') ctx.resume().then(fire).catch(() => {});
    else fire();
  } catch (e) {}
}

export function turnSvg(type, exitNo, exitAngleDeg) {
  const s = 'fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"';
  switch (type) {
    case 'left':
      return '<svg viewBox="0 0 28 28" ' + s + '><path d="M18 24V12H7"/><path d="M11.5 7.5L6.5 12L11.5 16.5"/></svg>';
    case 'right':
      return '<svg viewBox="0 0 28 28" ' + s + '><path d="M10 24V12H21"/><path d="M16.5 7.5L21.5 12L16.5 16.5"/></svg>';
    case 'slight-left':
      return '<svg viewBox="0 0 28 28" ' + s + '><path d="M16.5 24V15.5L8.5 7.5"/><path d="M8.5 13.5V7.5H14.5"/></svg>';
    case 'slight-right':
      return '<svg viewBox="0 0 28 28" ' + s + '><path d="M11.5 24V15.5L19.5 7.5"/><path d="M13.5 7.5H19.5V13.5"/></svg>';
    case 'sharp-left':
      return '<svg viewBox="0 0 28 28" ' + s + '><path d="M18.5 24V8.5L7.5 18"/><path d="M7.5 12.2V18H13.3"/></svg>';
    case 'sharp-right':
      return '<svg viewBox="0 0 28 28" ' + s + '><path d="M9.5 24V8.5L20.5 18"/><path d="M14.7 18H20.5V12.2"/></svg>';
    case 'keep-left':
      return '<svg viewBox="0 0 28 28" ' + s + '><path d="M14 24V14.5L20.5 8" opacity=".32"/><path d="M14 24V14.5L7.5 8"/><path d="M7.5 13.5V8H13"/></svg>';
    case 'keep-right':
      return '<svg viewBox="0 0 28 28" ' + s + '><path d="M14 24V14.5L7.5 8" opacity=".32"/><path d="M14 24V14.5L20.5 8"/><path d="M15 8H20.5V13.5"/></svg>';
    case 'uturn':
      return '<svg viewBox="0 0 28 28" ' + s + '><path d="M19 24V11a5 5 0 0 0-10 0v9"/><path d="M5.2 16.2L9 20.5L12.8 16.2"/></svg>';
    case 'roundabout': {
      const rb = HikeMath.buildRoundaboutIconSpec(exitNo, exitAngleDeg);
      return '<svg viewBox="0 0 28 28" ' + s + '>' +
        '<circle cx="' + rb.cx + '" cy="' + rb.cy + '" r="' + rb.r + '" stroke-width="2.1" opacity=".28"/>' +
        '<path d="' + rb.entryPath + '" stroke-width="2.4"/>' +
        '<path d="' + rb.arcPath + '" stroke-width="2.6"/>' +
        '<path d="' + rb.stemPath + '" stroke-width="2.4"/>' +
        '<path d="' + rb.headPath + '" stroke-width="2.2"/>' +
        '<text x="' + rb.cx + '" y="' + (rb.cy + 3.1) + '" text-anchor="middle" fill="currentColor" stroke="none" font-size="9" font-weight="800" font-family="ui-monospace,Menlo,monospace">' + rb.exitNo + '</text>' +
      '</svg>';
    }
    case 'finish':
      return '<svg viewBox="0 0 28 28" ' + s + '><circle cx="14" cy="14" r="8.5" stroke-width="2.4"/><circle cx="14" cy="14" r="3.4" fill="currentColor" stroke="none"/></svg>';
    default:
      return '<svg viewBox="0 0 28 28" ' + s + '><path d="M14 24V6"/><path d="M9 11L14 6L19 11"/></svg>';
  }
}

export function laneSvg(lane) {
  const paths = {
    straight: '<path d="M12 21V4.5"/><path d="M8.6 8.1L12 4.3L15.4 8.1"/>',
    left: '<path d="M12 21V11.5H4.8"/><path d="M8.1 8.2L4.6 11.5L8.1 14.8"/>',
    right: '<path d="M12 21V11.5H19.2"/><path d="M15.9 8.2L19.4 11.5L15.9 14.8"/>',
    'slight-left': '<path d="M12 21V13.4L6.6 6.6"/><path d="M6.5 11.1L6.4 6.4L10.9 7.5"/>',
    'slight-right': '<path d="M12 21V13.4L17.4 6.6"/><path d="M13.1 7.5L17.6 6.4L17.5 11.1"/>',
    'sharp-left': '<path d="M12 21V10.4L5.2 16.5"/><path d="M5.4 12.2L5 16.7L9.5 16.6"/>',
    'sharp-right': '<path d="M12 21V10.4L18.8 16.5"/><path d="M14.5 16.6L19 16.7L18.6 12.2"/>',
    uturn: '<path d="M15.5 21V10a3.5 3.5 0 0 0-7 0v6.2"/><path d="M5.7 13.6L8.5 16.8L11.3 13.6"/>'
  };
  const inds = Array.isArray(lane && lane.indications) && lane.indications.length ? lane.indications : ['straight'];
  const validInd = lane && lane.valid ? (lane.validIndication && inds.includes(lane.validIndication) ? lane.validIndication : null) : null;
  const dim = [], hi = [];
  for (let i = 0; i < inds.length; i++) {
    const k = inds[i], p = paths[k] || paths.straight;
    const isHi = !!(lane && lane.valid && (!validInd || validInd === k));
    (isHi ? hi : dim).push(p);
  }
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    (dim.length ? '<g stroke-width="2.1" opacity=".28">' + dim.join('') + '</g>' : '') +
    (hi.length ? '<g stroke-width="2.55" opacity="1">' + hi.join('') + '</g>' : '') +
  '</svg>';
}
