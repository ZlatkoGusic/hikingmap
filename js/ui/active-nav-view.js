// ViaPeak — Active Navigation .vp-card Pure HTML/SVG View Builders (Zero inline style="", Zero emojis)
import { esc, brg, fmtD } from '../core/state.js';

const SVG_W = 280;
const SVG_H = 54;
const PAD_X = 6;
const PAD_Y = 6;

export function fmtNavHm(ms) {
  if (!Number.isFinite(ms)) return '--:--';
  const d = new Date(ms);
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

export function fmtNavPaceVal(mps, profile) {
  if (!Number.isFinite(mps) || mps <= 0.05) return '--';
  if (profile === 'car') return String(Math.round(mps * 3.6));
  const minKm = 1000 / (mps * 60);
  if (minKm > 99) return '--';
  const m = Math.floor(minKm);
  const s = Math.round((minKm - m) * 60);
  return (s === 60 ? m + 1 : m) + ':' + String(s === 60 ? 0 : s).padStart(2, '0');
}

export function fmtNavPace(mps, profile) {
  const v = fmtNavPaceVal(mps, profile);
  if (v === '--') return '--';
  return profile === 'car' ? v + ' km/h' : v + ' /km';
}

export function computeActiveNavMetrics(snap) {
  const kin = snap && snap.kin ? snap.kin : null;
  const rt = snap && snap.route ? snap.route : null;
  const hasFix = Boolean(snap && snap.hasFix && kin);
  const offSt = kin && kin.offTrackState ? kin.offTrackState : null;
  const offTrack = Boolean(hasFix && offSt && offSt.offTrack && !(snap.gpsStaleSec > 30));
  const approach = Boolean(hasFix && offSt && offSt.approach);
  const arrived = Boolean(hasFix && kin.arrived);

  const remM = hasFix ? kin.remainingM : (rt ? rt.totalDistM : 0);
  const remAsc = hasFix ? kin.remainingAscentM : (rt && rt.hasElev ? rt.totalAscentM : 0);
  const remDesc = hasFix ? kin.remainingDescentM : (rt && rt.hasElev ? rt.totalDescentM : 0);
  const distTxt = (!hasFix && snap.mode === 'goto') ? 'Čekam GPS' : fmtD(remM);

  let elevGlance = '';
  if (snap.mode === 'route') {
    elevGlance = (rt && rt.hasElev) ? ('+' + Math.round(remAsc) + ' m') : 'DEM --';
  } else {
    if (remAsc > 0) elevGlance = 'ΔZ +' + Math.round(remAsc) + ' m';
    else if (remDesc > 0) elevGlance = 'ΔZ -' + Math.round(remDesc) + ' m';
    else elevGlance = 'Direktno';
  }

  let etaTxt = '--:--';
  if (hasFix) etaTxt = arrived ? '00:00' : fmtNavHm(kin.etaMs);
  else if (rt && rt.plannedDurSec > 0) etaTxt = '~' + Math.max(1, Math.round(rt.plannedDurSec / 60)) + ' min';

  let pillText = 'Čekam GPS...';
  let pillTone = 'wait';
  if (arrived) {
    pillText = 'Cilj dostignut';
    pillTone = 'ok';
  } else if (snap.gpsStaleSec > 30) {
    pillText = 'GPS star ' + snap.gpsStaleSec + 's';
    pillTone = 'warn';
  } else if (!hasFix) {
    pillText = 'Čekam GPS...';
    pillTone = 'wait';
  } else if (kin.sunsetStatus === 'red' && kin.afterDarkMin > 0) {
    pillText = 'Poslije mraka +' + kin.afterDarkMin + 'm';
    pillTone = 'danger';
  } else if (approach) {
    pillText = 'Prilaz · ' + fmtD(kin.snap ? kin.snap.distToRouteM : 0);
    pillTone = 'info';
  } else if (kin.status === 'backward') {
    pillText = 'Udaljavaš se';
    pillTone = 'warn';
  } else if (kin.status === 'paused') {
    pillText = 'Pauza';
    pillTone = 'wait';
  } else {
    const vKmh = Number.isFinite(kin.vmgKmh) ? kin.vmgKmh : 0;
    pillText = 'VMG ' + vKmh.toFixed(1) + ' km/h';
    pillTone = kin.sunsetStatus === 'amber' ? 'warn' : 'ok';
  }

  let offText = '';
  if (offTrack && kin.snap) {
    offText = 'Sišao sa staze · ' + Math.round(kin.snap.distToRouteM) + ' m · ' + brg(kin.snap.returnBearingDeg) + ' nazad';
  }

  const vmgCell = hasFix ? (kin.vmgKmh >= 0 ? '' : '−') + Math.abs(kin.vmgKmh).toFixed(1) + ' km/h' : '--';
  const paceCell = hasFix
    ? fmtNavPaceVal(kin.effectivePaceMps, snap.profile) + ' / ' + fmtNavPaceVal(kin.basePaceMps, snap.profile)
    : (rt ? '-- / ' + fmtNavPaceVal(rt.basePaceMps, snap.profile) : '--');
  const elevCell = snap.mode === 'route'
    ? (rt && rt.hasElev ? '+' + Math.round(remAsc) + ' m / -' + Math.round(remDesc) + ' m' : 'Bez DEM visina')
    : (remAsc > 0 ? '+' + Math.round(remAsc) + ' m' : (remDesc > 0 ? '-' + Math.round(remDesc) + ' m' : '0 m'));

  let xteCell = '--';
  if (hasFix) {
    if (snap.mode === 'goto') {
      const xm = Math.round(kin.xteM || 0);
      xteCell = Math.abs(xm) < 2 ? 'Na pravcu' : Math.abs(xm) + ' m ' + (xm < 0 ? 'L' : 'D');
    } else if (kin.snap) {
      const dm = Math.round(kin.snap.distToRouteM);
      xteCell = offTrack ? dm + ' m (van staze)' : (dm <= 10 ? 'Na stazi' : dm + ' m');
    }
  }

  let sunCell = snap.sunsetMs ? 'Zalazak ' + fmtNavHm(snap.sunsetMs) : 'Zalazak --';
  let sunTone = 'ok';
  if (hasFix && snap.sunsetMs) {
    if (kin.sunsetStatus === 'red') {
      sunCell = 'Zalazak ' + fmtNavHm(snap.sunsetMs) + ' · Poslije mraka +' + kin.afterDarkMin + 'm';
      sunTone = 'danger';
    } else if (kin.sunsetStatus === 'amber') {
      sunCell = 'Zalazak ' + fmtNavHm(snap.sunsetMs) + ' · Blizu sumraka';
      sunTone = 'warn';
    } else {
      sunCell = 'Zalazak ' + fmtNavHm(snap.sunsetMs) + ' · Prije mraka';
      sunTone = 'ok';
    }
  }

  return {
    distTxt, elevGlance, etaTxt, pillText, pillTone,
    offTrack, offText, arrived,
    vmgCell, paceCell, elevCell, xteCell, sunCell, sunTone
  };
}

export function buildMiniElevProfileSvg(route) {
  if (!route || !route.hasElev || !Array.isArray(route.elevations) || route.pts.length < 2) {
    return { html: '<div class="vp-anav-prof-empty">Visinski profil nije u offline DEM kešu</div>', meta: null };
  }
  const cum = route.cumDistM;
  const el = route.elevations;
  const totalD = Math.max(1, route.totalDistM);
  const vals = [];
  for (let i = 0; i < el.length; i++) if (Number.isFinite(el[i])) vals.push(el[i]);
  if (vals.length < 2) return { html: '<div class="vp-anav-prof-empty">Visinski profil nije u offline DEM kešu</div>', meta: null };

  const minE = Math.min(...vals);
  const maxE = Math.max(...vals);
  const spanE = Math.max(10, maxE - minE);
  const innerW = SVG_W - PAD_X * 2;
  const innerH = SVG_H - PAD_Y * 2;
  const step = Math.max(1, Math.floor(el.length / 72));
  const polyPts = [];
  let firstX = PAD_X;
  let lastX = PAD_X + innerW;

  for (let i = 0; i < el.length; i += step) {
    if (!Number.isFinite(el[i])) continue;
    const x = PAD_X + (cum[i] / totalD) * innerW;
    const y = PAD_Y + innerH - ((el[i] - minE) / spanE) * innerH;
    if (!polyPts.length) firstX = x;
    lastX = x;
    polyPts.push(x.toFixed(1) + ',' + y.toFixed(1));
  }
  const lastIdx = el.length - 1;
  if (Number.isFinite(el[lastIdx])) {
    const x = PAD_X + innerW;
    const y = PAD_Y + innerH - ((el[lastIdx] - minE) / spanE) * innerH;
    lastX = x;
    polyPts.push(x.toFixed(1) + ',' + y.toFixed(1));
  }
  const baseLineY = (PAD_Y + innerH).toFixed(1);
  const areaPts = firstX.toFixed(1) + ',' + baseLineY + ' ' + polyPts.join(' ') + ' ' + lastX.toFixed(1) + ',' + baseLineY;

  const html =
    '<div class="vp-anav-prof">' +
      '<div class="vp-anav-prof-hd"><span>Profil visine</span><span>' + Math.round(minE) + '–' + Math.round(maxE) + ' m</span></div>' +
      '<svg class="vp-anav-prof-svg" data-anav-prof-svg="1" viewBox="0 0 ' + SVG_W + ' ' + SVG_H + '" preserveAspectRatio="none" aria-hidden="true">' +
        '<polygon class="vp-anav-prof-area" points="' + areaPts + '"/>' +
        '<polyline class="vp-anav-prof-line" points="' + polyPts.join(' ') + '"/>' +
        '<line class="vp-anav-prof-cur" data-anav-cur-x="1" x1="' + PAD_X + '" y1="' + PAD_Y + '" x2="' + PAD_X + '" y2="' + (PAD_Y + innerH) + '"/>' +
        '<circle class="vp-anav-prof-dot" data-anav-cur-pt="1" cx="' + PAD_X + '" cy="' + (PAD_Y + innerH * 0.5) + '" r="3.4"/>' +
      '</svg>' +
    '</div>';

  return { html, meta: { minE, spanE, totalD, padX: PAD_X, padY: PAD_Y, innerW, innerH } };
}

export function buildActiveNavCardHtml(snap, ui) {
  const m = computeActiveNavMetrics(snap);
  const isExp = Boolean(ui && ui.expanded);
  const isConfirm = Boolean(ui && ui.confirmStop);
  const isRoute = snap.mode === 'route';
  const prof = isRoute ? buildMiniElevProfileSvg(snap.route) : { html: '', meta: null };
  const followLbl = snap.followCam ? 'Prati' : 'Centriraj';
  const orientLbl = snap.mapRot ? 'Smjer' : 'Sjever';
  const muteLbl = snap.offTrackMuted ? 'Utišano' : 'Utišaj';

  const html =
    '<div class="vp-card vp-anav-card' + (isExp ? ' is-expanded' : '') + (m.offTrack ? ' is-offtrack' : '') + (m.arrived ? ' is-arrived' : '') + '" data-vp-tool="active-nav" data-vp-state="' + (isExp ? 'deep' : 'glance') + '">' +
      '<div class="vp-grab" aria-hidden="true"><span></span></div>' +
      '<div class="vp-head-row vp-anav-head-row">' +
        '<button type="button" class="vp-btn vp-head vp-anav-head" data-anav-act="toggle" aria-expanded="' + (isExp ? 'true' : 'false') + '">' +
          '<span class="vp-anav-left">' +
            '<span class="vp-anav-arrow-box" aria-hidden="true">' +
              '<svg class="vp-anav-arrow-svg" data-anav-arrow="1" viewBox="0 0 24 24">' +
                '<g data-anav-arrow-g="1" transform="rotate(0 12 12)"><path d="M12 2.5L19.5 20L12 16L4.5 20Z"/></g>' +
              '</svg>' +
            '</span>' +
            '<span class="vp-anav-main">' +
              '<span class="vp-hero vp-anav-dist" data-anav-dist="1">' + esc(m.distTxt) + '</span>' +
              '<span class="vp-anav-meta"><span data-anav-asc="1">' + esc(m.elevGlance) + '</span> · <span class="vp-anav-name">' + esc(snap.name || 'Navigacija') + '</span></span>' +
            '</span>' +
          '</span>' +
          '<span class="vp-anav-right">' +
            '<span class="vp-anav-eta" data-anav-eta="1">' + esc(m.etaTxt) + '</span>' +
            '<span class="vp-anav-pill is-' + m.pillTone + '" data-anav-pill="1">' + esc(m.pillText) + '</span>' +
          '</span>' +
        '</button>' +
      '</div>' +
      '<div class="vp-anav-off"' + (m.offTrack ? '' : ' hidden') + ' data-anav-off-bar="1">' +
        '<span class="vp-anav-off-txt" data-anav-off-txt="1">' + esc(m.offText) + '</span>' +
        '<button type="button" class="vp-btn vp-anav-mute' + (snap.offTrackMuted ? ' is-muted' : '') + '" data-anav-act="mute">' + esc(muteLbl) + '</button>' +
      '</div>' +
      '<div class="vp-anav-arrived"' + (m.arrived ? '' : ' hidden') + ' data-anav-arr-bar="1">' +
        '<span class="vp-anav-arr-txt">Cilj dostignut</span>' +
        '<button type="button" class="vp-btn vp-anav-done-btn" data-anav-act="stop-now">Završi</button>' +
      '</div>' +
      '<div class="vp-anav-confirm"' + (isConfirm ? '' : ' hidden') + ' data-anav-confirm-bar="1">' +
        '<span class="vp-anav-cf-txt">Zaustaviti navigaciju?</span>' +
        '<span class="vp-anav-cf-btns">' +
          '<button type="button" class="vp-btn vp-anav-stop-yes" data-anav-act="stop-yes">Zaustavi</button>' +
          '<button type="button" class="vp-btn vp-anav-stop-no" data-anav-act="stop-no">Nastavi</button>' +
        '</span>' +
      '</div>' +
      '<div class="vp-body vp-anav-body vp-anav-deep">' +
        '<div class="vp-anav-grid">' +
          '<div class="vp-cell"><span class="vp-k">VMG</span><span class="vp-v" data-anav-k-vmg="1">' + esc(m.vmgCell) + '</span></div>' +
          '<div class="vp-cell"><span class="vp-k">' + (snap.profile === 'car' ? 'Brzina (km/h)' : 'Tempo (/km)') + '</span><span class="vp-v" data-anav-k-pace="1">' + esc(m.paceCell) + '</span></div>' +
          '<div class="vp-cell"><span class="vp-k">Preostalo +m / -m</span><span class="vp-v" data-anav-k-elev="1">' + esc(m.elevCell) + '</span></div>' +
          '<div class="vp-cell"><span class="vp-k">' + (isRoute ? 'Odstupanje' : 'Bočni otklon (XTE)') + '</span><span class="vp-v" data-anav-k-xte="1">' + esc(m.xteCell) + '</span></div>' +
          '<div class="vp-cell vp-anav-sun-cell is-' + m.sunTone + '" data-anav-sun-cell="1"><span class="vp-k">Zalazak sunca vs. ETA</span><span class="vp-v" data-anav-k-sun="1">' + esc(m.sunCell) + '</span></div>' +
        '</div>' +
        prof.html +
        '<div class="vp-anav-acts' + (isRoute ? ' is-4' : ' is-3') + '">' +
          '<button type="button" class="vp-btn vp-anav-btn' + (snap.followCam ? ' is-on' : '') + '" data-anav-act="recenter" data-anav-follow-btn="1">' + esc(followLbl) + '</button>' +
          '<button type="button" class="vp-btn vp-anav-btn' + (snap.mapRot ? ' is-on' : '') + '" data-anav-act="orient" data-anav-orient-btn="1">' + esc(orientLbl) + '</button>' +
          (isRoute ? '<button type="button" class="vp-btn vp-anav-btn" data-anav-act="reverse">Okreni</button>' : '') +
          '<button type="button" class="vp-btn vp-anav-btn is-danger" data-anav-act="stop-ask">Zaustavi</button>' +
        '</div>' +
      '</div>' +
    '</div>';

  return { html, profMeta: prof.meta };
}
