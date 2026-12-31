// ViaPeak — Map Scale Bar, Offline Sunrise/Sunset & Emergency SOS Position (Level 1)
import { navState, MPP0, CSSPX, gScalePresets, nfd } from './state.js';
import { getUserProfile, sanitizePhoneForUri } from '../ui/account-profile.js';
import { t, getLang, getAppLocaleTag } from '../core/i18n.js';
import { kindLabel } from '../search/text.js';

let scaleBarBound = false;
let scaleRaf = 0;
let lastScaleLabel = '';
let lastScaleWidth = -1;

/* ---------- Mjerilo karte (vidljiva metarska skala + 1:N) ---------- */
export function updScale() {
  const txtEl = $('gScaleTxt');
  const lineEl = $('gScaleLine');
  if (!txtEl && !lineEl) return;
  const sc = HikeMath.calcScaleBar(map.getCenter().lat, map.getZoom(), 90);
  if (sc.label === lastScaleLabel && sc.widthPx === lastScaleWidth) return;
  lastScaleLabel = sc.label;
  lastScaleWidth = sc.widthPx;
  if (txtEl) txtEl.textContent = sc.label;
  if (lineEl) lineEl.style.width = sc.widthPx + 'px';
}

function scheduleScaleUpd() {
  if (typeof requestAnimationFrame !== 'function') { updScale(); return; }
  if (scaleRaf) return;
  scaleRaf = requestAnimationFrame(() => {
    scaleRaf = 0;
    updScale();
  });
}

export function setScale(S) {
  if (!(S > 0)) return;
  map.setZoom(Math.log2(MPP0 * Math.cos(rad(map.getCenter().lat)) / (S * CSSPX)));
}

export function cycleScalePreset() {
  navState.gScalePreIdx = (navState.gScalePreIdx + 1) % gScalePresets.length;
  setScale(gScalePresets[navState.gScalePreIdx]);
}

export function initScaleBar() {
  if (scaleBarBound) return;
  scaleBarBound = true;
  map.on('move', scheduleScaleUpd);
  map.on('moveend resize', updScale);
  updScale();
  document.addEventListener('gesturestart', e => e.preventDefault());
}

/* --- Zalazak sunca (računa se na uređaju, radi offline) --- */
export function sunTimes(date, lat, lng) {
  const R = Math.PI / 180, dm = 864e5, J1970 = 2440588, J2000 = 2451545, J0 = 0.0009, ob = R * 23.4397, toJ = d => d.valueOf() / dm - 0.5 + J1970, fromJ = j => new Date((j + 0.5 - J1970) * dm);
  const lw = R * -lng, phi = R * lat, dd = toJ(date) - J2000, n = Math.round(dd - J0 - lw / (2 * Math.PI)), ds = J0 + lw / (2 * Math.PI) + n, M = R * (357.5291 + 0.98560028 * ds),
    C = R * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)), Lg = M + C + R * 102.9372 + Math.PI, dec = Math.asin(Math.sin(ob) * Math.sin(Lg)), Jn = J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * Lg);
  const at = h => {
    const c = (Math.sin(h * R) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
    if (c > 1 || c < -1) return [null, null];
    const w = Math.acos(c), a = J0 + (w + lw) / (2 * Math.PI) + n, Js = J2000 + a + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * Lg);
    return [fromJ(Jn - (Js - Jn)), fromJ(Js)];
  };
  const [sr, ss] = at(-0.833), [dawn, dusk] = at(-6);
  return { sr, ss, dawn, dusk, noon: fromJ(Jn) };
}

export const hm = x => x ? x.toLocaleTimeString(getAppLocaleTag(), { hour: '2-digit', minute: '2-digit', hour12: false }) : '—';
export const hmin = ms => Math.floor(ms / 36e5) + ' h ' + String(Math.round(ms % 36e5 / 6e4)).padStart(2, '0') + ' min';

export function sunOpen(off = 0) {
  navState.sunOff = Number.isFinite(off) ? off : 0;
  const r = refPt() || map.getCenter();
  const d = new Date();
  d.setDate(d.getDate() + navState.sunOff);
  const st = sunTimes(d, r.lat, r.lng), now = new Date();
  let h = '<div data-vp-sheet="sun"><b>' + esc(t('sun.title')) + '</b> <small>(' + esc(d.toLocaleDateString(getAppLocaleTag())) + ' · ' + esc(r === me ? t('sun.yourLoc') : t('sun.mapCenter')) + ')</small>';
  if (!st.ss) h += '<p>' + esc(t('sun.noEvents')) + '</p>';
  else {
    if (!navState.sunOff) {
      const statusTxt = now < st.sr
        ? t('sun.beforeSunrise')
        : (now < st.ss ? t('sun.leftDay', { hm: hmin(st.ss - now) }) : (now < st.dusk ? t('sun.twilightLeft', { hm: hmin(st.dusk - now) }) : t('sun.night')));
      h += '<div class="kv"><span class="' + (now > st.dusk || now < st.dawn ? 'warn' : now > st.ss ? 'warn' : 'okc') + '" style="font-size:18px">' + esc(statusTxt) + '</span></div>';
    }
    h += '<div class="kv">' + esc(t('sun.sunriseLbl')) + ' <b>' + hm(st.sr) + '</b> · ' + esc(t('sun.sunsetLbl')) + ' <b>' + hm(st.ss) + '</b><small>' +
      esc(t('sun.civilSummary', { dawn: hm(st.dawn), dusk: hm(st.dusk), len: hmin(st.ss - st.sr) })) + '</small></div>';
    if (navState.routeEstMs) {
      const baseMs = Math.max(now.getTime(), new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime());
      const arr = new Date(baseMs + (navState.sunOff ? 0 : navState.routeEstMs));
      const lastGo = new Date(st.ss.getTime() - navState.routeEstMs);
      h += '<div class="kv"><b>' + esc(t('sun.lastRoute')) + '</b> (≈ ' + HikeMath.fmtDurationShort(navState.routeEstMs) + ')' +
        (navState.sunOff ? '' : '<br>' + esc(t('sun.ifLeaveNow')) + ' <b class="' + (arr > st.ss ? 'warn' : 'okc') + '">' + hm(arr) + '</b>' + esc(arr > st.ss ? t('sun.afterSunset') : t('sun.beforeSunset', { hm: hmin(st.ss - arr) }))) +
        '<br>' + esc(t('sun.leaveBy')) + ' <b>' + hm(lastGo) + '</b> ' + esc(t('sun.toArriveBefore')) + '</div>';
    }
  }
  sheet(h + '<div class="row actRow"><button class="gray" onclick="sunOpen(' + (navState.sunOff - 1) + ')">' + esc(t('sun.prevDay')) + '</button><button onclick="sunOpen(0)">' + esc(t('sun.today')) + '</button><button class="gray" onclick="sunOpen(' + (navState.sunOff + 1) + ')">' + esc(t('sun.nextDay')) + '</button></div></div>');
}

/* --- Hitno: moja pozicija --- */
export function utm(lat, lng) {
  const a = 6378137, k0 = 0.9996, e2 = 0.00669438, ep2 = e2 / (1 - e2), zone = Math.floor((lng + 180) / 6) + 1, ph = rad(lat), la = rad(lng) - rad((zone - 1) * 6 - 180 + 3), N = a / Math.sqrt(1 - e2 * Math.sin(ph) ** 2),
    T = Math.tan(ph) ** 2, C = ep2 * Math.cos(ph) ** 2, A = Math.cos(ph) * la, M = a * ((1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 ** 3 / 256) * ph - (3 * e2 / 8 + 3 * e2 * e2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * ph) + (15 * e2 * e2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * ph) - 35 * e2 ** 3 / 3072 * Math.sin(6 * ph));
  const E = k0 * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep2) * A ** 5 / 120) + 5e5;
  let Nn = k0 * (M + N * Math.tan(ph) * (A * A / 2 + (5 - T + 9 * C + 4 * C * C) * A ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * ep2) * A ** 6 / 720));
  if (lat < 0) Nn += 1e7;
  return zone + 'CDEFGHJKLMNPQRSTUVWX'[Math.max(0, Math.min(19, Math.floor((lat + 80) / 8)))] + ' ' + Math.round(E) + ' ' + Math.round(Nn);
}

export const dms = (v, p, n) => {
  const a = Math.abs(v), d = Math.floor(a), m = Math.floor((a - d) * 60), s = ((a - d) * 60 - m) * 60;
  return d + '°' + String(m).padStart(2, '0') + '′' + nfd(s, 1).padStart(4, '0') + '″ ' + (v >= 0 ? p : n);
};

export function sosTick(pos) {
  const c = pos.coords;
  navState.lastFix = { lat: c.latitude, lng: c.longitude, alt: c.altitude, acc: c.accuracy, t: pos.timestamp };
  if (Date.now() - navState.lastSave > 20000) {
    navState.lastSave = Date.now();
    dbSet('meta', 'last', navState.lastFix);
  }
  if (navState.sosOn) sosDraw();
}

export const sosText = f => HikeMath.formatSosText(f, utm, getLang());

export function sosMsg(txt, warn = false) {
  const el = $('sMsg');
  if (!el) return;
  el.style.display = txt ? 'block' : 'none';
  el.innerHTML = txt ? '<span class="' + (warn ? 'warn' : 'okc') + '">' + esc(txt) + '</span>' : '';
}

export async function sosOpen() {
  navState.sosOn = true;
  startWatch();
  if (!navState.lastFix) navState.lastFix = await dbGet('meta', 'last');
  const prof = getUserProfile();
  const contactHtml = prof.sosPhone
    ? '<div class="kv" id="sContact"><small>' + esc(t('sos.contact')) + '</small><b>' +
      (prof.sosName ? esc(prof.sosName) + ' · ' : '') + esc(prof.sosPhone) + '</b></div>'
    : '';
  sheet('<div data-vp-sheet="sos"><b class="warn">' + esc(t('sos.title')) + '</b>' + contactHtml + '<div id="sSt" class="kv"></div><div id="sMsg" class="kv" style="display:none"></div><div class="kv"><small>' + esc(t('sos.coordsWgs')) + '</small><div class="mono" id="sDD">—</div><span id="sDMS"></span></div><div class="kv"><small>' + esc(t('sos.utm')) + '</small><b id="sUTM">—</b></div><div class="kv" id="sMeta"></div><div class="kv" id="sNear"></div>' +
    '<div class="row actRow"><button onclick="sosCopy()">' + esc(t('sos.copy')) + '</button><button class="gray" onclick="sosShare()">' + esc(t('sos.share')) + '</button><button class="gray" onclick="sosSms()">' + esc(t('sos.sms')) + '</button><button class="red" onclick="location.href=\'tel:112\'">' + esc(t('sos.call112')) + '</button></div><small>' + esc(t('sos.smsTip')) + '</small></div>');
  sosDraw();
}

export function sosDraw() {
  if (!$('sDD')) { navState.sosOn = false; return; }
  const f = navState.lastFix;
  if (!f) {
    $('sSt').innerHTML = '<span class="warn">' + esc(t('sos.noFixTitle')) + '</span> ' + esc(t('sos.noFixSub'));
    $('sDD').textContent = '—'; $('sDMS').textContent = ''; $('sUTM').textContent = '—'; $('sMeta').textContent = '';
    $('sNear').innerHTML = '<small>' + esc(t('sos.noOfflineHint')) + '</small>';
    return;
  }
  const age = (Date.now() - f.t) / 6e4;
  $('sSt').innerHTML = age > 2
    ? '<span class="warn">' + esc(t('sos.lastKnownAge', { min: Math.round(age) })) + '</span>'
    : '<span class="okc">' + esc(t('sos.livePos')) + '</span>';
  $('sDD').textContent = f.lat.toFixed(5) + ', ' + f.lng.toFixed(5);
  $('sDMS').textContent = dms(f.lat, 'N', 'S') + '  ' + dms(f.lng, 'E', 'W');
  $('sUTM').textContent = utm(f.lat, f.lng);
  const altTxt = f.alt != null && Number.isFinite(f.alt) ? Math.round(f.alt) + ' m' : '—';
  const accTxt = f.acc != null && Number.isFinite(f.acc) && f.acc > 0 ? '±' + Math.round(f.acc) + ' m' : '—';
  $('sMeta').innerHTML = esc(t('sos.metaEle')) + ' <b>' + altTxt + '</b> · ' + esc(t('sos.metaAcc')) + ' <b>' + accTxt + '</b>';
  const k = Math.cos(rad(f.lat)) * 111.3, best = [];
  (PL || []).forEach(p => {
    const dy = (p.a - f.lat) * 111.3, dx = (p.o - f.lng) * k, q = dx * dx + dy * dy;
    if (best.length < 3 || q < best[best.length - 1].q) {
      best.push({ p, q });
      best.sort((x, y) => x.q - y.q);
      if (best.length > 3) best.pop();
    }
  });
  $('sNear').innerHTML = best.length
    ? '<small>' + esc(t('sos.nearestTitle')) + '</small>' + best.map(({ p }) => esc(p.n) + ' <small style="display:inline">(' + esc(kindLabel(p.k) || p.k) + ') · ' + fmtD(dist(f, { lat: p.a, lng: p.o })) + ' ' + CARD[Math.round(bearing(f, { lat: p.a, lng: p.o }) / 22.5) % 16] + '</small>').join('<br>')
    : '<small>' + esc(t('sos.noOfflineHint')) + '</small>';
}

export const sosCopy = () => {
  const txt = sosText(navState.lastFix);
  if (!txt) { sosMsg(t('sos.needGps'), true); gBeep(false); return; }
  (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(
    () => sosMsg(t('sos.copied')),
    () => sosMsg(t('sos.copyFail'), true)
  );
};

export const sosShare = () => {
  const txt = sosText(navState.lastFix);
  if (!txt) { sosMsg(t('sos.needGps'), true); gBeep(false); return; }
  if (navigator.share) navigator.share({ text: txt }).catch(() => {}); else sosCopy();
};

export const sosSms = () => {
  const txt = sosText(navState.lastFix);
  if (!txt) { sosMsg(t('sos.needGps'), true); gBeep(false); return; }
  const phoneUri = sanitizePhoneForUri(getUserProfile().sosPhone);
  location.href = 'sms:' + phoneUri + '?&body=' + encodeURIComponent(txt);
};
