// ViaPeak — Pure HTML Views for Touch Account / Profile / Settings / Privacy Sheet (Level 1)
import { uiState, gLayers } from './state.js';
import { HikePlatform } from './platform.js';
import { escHtml, getProfileInitials } from './account-profile.js';

const SVG_USER = '<svg class="uiIco" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.2" r="3.6"/><path d="M5 19.6a7 7 0 0 1 14 0"/></svg>';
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

function renderActiveStrip(st) {
  const blocks = [];
  if (st.recInfo) {
    const r = st.recInfo;
    blocks.push(
      '<div class="vp-acc-act-card is-rec">' +
        '<div class="vp-acc-act-head"><span class="vp-acc-dot"></span><b>' + (r.paused ? 'Snimanje pauzirano' : 'Snimanje aktivno') + '</b><small>' + escHtml(r.meta) + '</small></div>' +
        '<div class="vp-acc-act-btns">' +
          '<button type="button" class="vp-acc-pill is-danger" data-acc-act="rec-stop">Zaustavi</button>' +
          '<button type="button" class="vp-acc-pill" data-acc-act="rec-pause">' + (r.paused ? 'Nastavi' : 'Pauziraj') + '</button>' +
          '<button type="button" class="vp-acc-pill" data-acc-act="rec-color"><span class="vp-acc-sw-dot" data-rec-hex="' + escHtml(r.hex) + '"></span>' + escHtml(r.colName) + '</button>' +
          '<button type="button" class="vp-acc-pill is-ghost" data-acc-act="rec-discard">Odbaci</button>' +
        '</div>' +
      '</div>'
    );
  }
  if (st.navTitle) {
    blocks.push(
      '<div class="vp-acc-act-card is-nav">' +
        '<div class="vp-acc-act-head"><b>Navigacija: ' + escHtml(st.navTitle) + '</b></div>' +
        '<button type="button" class="vp-acc-pill is-danger" data-acc-act="nav-stop">Prekini navigaciju</button>' +
      '</div>'
    );
  }
  if (st.toolLabel) {
    blocks.push(
      '<div class="vp-acc-act-card is-tool">' +
        '<div class="vp-acc-act-head"><b>Aktivan alat: ' + escHtml(st.toolLabel) + '</b></div>' +
        '<button type="button" class="vp-acc-pill is-danger" data-acc-act="tool-exit">Zatvori alat</button>' +
      '</div>'
    );
  }
  return blocks.length ? '<div class="vp-acc-active">' + blocks.join('') + '</div>' : '';
}

export function renderAccountMain(st) {
  const p = st.profile;
  const initials = getProfileInitials(p.name);
  const displayName = p.name ? escHtml(p.name) : 'Lokalni profil';
  const statStr = st.tracksCount + ' ruta · ' + st.markersCount + ' markera · ' + st.offlineCount + ' offline';
  const sosBadge = p.sosPhone ? '<span class="vp-acc-sos-ok">SOS ✓</span>' : '';
  const layerName = (gLayers[uiState.gLayIdx] && gLayers[uiState.gLayIdx].name) || 'Alpska Topo';
  const isNight = uiState.gThemeId === 'night';
  const isSun = uiState.gDispMode === 1;
  const fsOn = typeof globalThis.gIsFs === 'function' && globalThis.gIsFs();
  const canFs = typeof globalThis.gCanFs === 'function' && globalThis.gCanFs();
  const showInstall = !HikePlatform.isStandalone && !HikePlatform.isNative;
  const clearLbl = st.clearArmed ? 'Potvrdi brisanje?' : 'Obriši crteže';

  return (
    '<div class="vp-acc-hd">' +
      '<div class="vp-acc-avatar' + (initials ? ' has-init' : '') + '" aria-hidden="true">' + (initials ? escHtml(initials) : SVG_USER) + '</div>' +
      '<div class="vp-acc-id">' +
        '<div class="vp-acc-name-row"><b class="vp-acc-name">' + displayName + '</b>' + sosBadge + '</div>' +
        '<div class="vp-acc-stats">' + escHtml(statStr) + '</div>' +
      '</div>' +
      '<button type="button" class="vp-acc-edit-btn" data-acc-act="open-profile">Uredi</button>' +
    '</div>' +
    '<div class="vp-acc-body">' +
      '<button type="button" class="vp-acc-plan-pill" data-acc-act="open-plan">' +
        '<span class="vp-acc-plan-dot" aria-hidden="true"></span>' +
        '<span class="vp-acc-plan-pill-txt">' + escHtml(st.entitlement && !st.entitlement.earlyAccess ? 'Plan i alati · ViaPeak' : 'Rani pristup · Svi alati otključani') + '</span>' +
        '<span class="vp-acc-chev" aria-hidden="true">' + SVG_CHEV + '</span>' +
      '</button>' +
      renderActiveStrip(st) +
      '<div class="vp-acc-quick" role="group" aria-label="Brze terenske akcije">' +
        '<button type="button" class="vp-acc-qbtn' + (st.recInfo ? ' is-rec' : '') + '" data-acc-act="quick-rec">' +
          '<span class="vp-acc-qico">' + ico(st.recInfo ? 'stop' : 'record') + '</span><span>' + (st.recInfo ? 'Snimanje' : 'Snimaj') + '</span>' +
        '</button>' +
        '<button type="button" class="vp-acc-qbtn" data-acc-act="quick-sun">' +
          '<span class="vp-acc-qico">' + ico('sunset') + '</span><span>Zalazak</span>' +
        '</button>' +
        '<button type="button" class="vp-acc-qbtn is-sos" data-acc-act="quick-sos">' +
          '<span class="vp-acc-qico">' + ico('alert') + '</span><span>Hitno SOS</span>' +
        '</button>' +
      '</div>' +

      '<div class="vp-acc-sec">PRIKAZ I KARTA</div>' +
      '<div class="vp-acc-group">' +
        '<div class="vp-acc-seg-row"><span class="vp-acc-lbl">Tema prikaza</span><div class="vp-acc-segs">' +
          segBtn('data-acc-theme', 'day', 'Dan', !isNight) + segBtn('data-acc-theme', 'night', 'Noć', isNight) +
        '</div></div>' +
        '<div class="vp-acc-seg-row"><span class="vp-acc-lbl">Ekran za sunce</span><div class="vp-acc-segs">' +
          segBtn('data-acc-disp', '0', 'Standard', !isSun) + segBtn('data-acc-disp', '1', 'Sunce', isSun) +
        '</div></div>' +
        navRow('open-layers', 'Sloj karte', layerName) +
        navRow('open-offline', 'Offline mape', st.offSub) +
      '</div>' +

      '<div class="vp-acc-sec">NAVIGACIJA I KOMPAS</div>' +
      '<div class="vp-acc-group">' +
        '<div class="vp-acc-seg-col"><span class="vp-acc-lbl">Profil rute</span><div class="vp-acc-segs vp-acc-segs-3">' +
          segBtn('data-acc-rtprof', 'trail', 'Staza', st.rtProf === 'trail') +
          segBtn('data-acc-rtprof', 'foot', 'Pješke', st.rtProf === 'foot') +
          segBtn('data-acc-rtprof', 'car', 'Auto', st.rtProf === 'car') +
        '</div></div>' +
        '<div class="vp-acc-seg-col"><span class="vp-acc-lbl">Tempo hoda <small>(Zona povratka)</small></span><div class="vp-acc-segs vp-acc-segs-4">' +
          segBtn('data-acc-pace', 'auto', 'Auto', st.paceMode === 'auto') +
          segBtn('data-acc-pace', 'easy', 'Lagani', st.paceMode === 'easy') +
          segBtn('data-acc-pace', 'std', 'Std', st.paceMode === 'std') +
          segBtn('data-acc-pace', 'fast', 'Brzi', st.paceMode === 'fast') +
        '</div></div>' +
        swRow('toggle-autozoom', 'Auto-zum u vožnji', 'Prilagođava zum brzini i skretanju', st.autoZoom) +
        swRow('toggle-navsound', 'Zvuk skretanja', 'Kratki zvučni tonovi bez glasa', st.navSound) +
        swRow('toggle-travelplace', 'Obavijesti o mjestima', 'Gradovi, regije i sela u Auto vožnji', st.travelPlace) +
        navRow('open-cal', 'Kompas i kalibracija', st.compassSub) +
      '</div>' +

      '<div class="vp-acc-sec">UREĐAJ I BATERIJA</div>' +
      '<div class="vp-acc-group">' +
        '<div class="vp-acc-seg-row"><span class="vp-acc-lbl">Upravljanje</span><div class="vp-acc-segs">' +
          segBtn('data-acc-touch', '1', 'Dodir', uiState.gTouchMode) + segBtn('data-acc-touch', '0', 'Rukavice', !uiState.gTouchMode) +
        '</div></div>' +
        swRow('toggle-awake', 'Ekran uvijek upaljen', 'Sprječava gašenje ekrana tokom hoda', st.keepAwake) +
        swRow('toggle-oled', 'Auto-OLED štednja (45 s)', 'Tamni ekran tokom snimanja i rute', st.autoOled) +
        swRow('toggle-fs', 'Puni ekran', canFs ? 'Sakrij traku browsera' : 'iOS: Dodaj na početni ekran', fsOn) +
      '</div>' +

      '<div class="vp-acc-sec">PODACI I PRIVATNOST</div>' +
      '<div class="vp-acc-group">' +
        '<div class="vp-acc-dual">' +
          '<button type="button" class="vp-acc-dbtn" data-acc-act="open-backup">' + ico('save', 'sm') + '<span>Backup (JSON)</span></button>' +
          '<button type="button" class="vp-acc-dbtn' + (st.clearArmed ? ' is-armed' : ' is-warn') + '" data-acc-act="clear-drawings">' + ico('eraser', 'sm') + '<span>' + clearLbl + '</span></button>' +
        '</div>' +
        navRow('open-privacy', 'Privatnost (Privacy)', '100% lokalno · bez praćenja i naloga') +
        (showInstall ? navRow('install-app', 'Instaliraj aplikaciju', HikePlatform.canPrompt ? 'Instaliraj jednim dodirom (offline)' : 'Dodaj na početni ekran · PWA') : '') +
      '</div>' +
      '<div class="vp-acc-foot">ViaPeak · v167 · Rani pristup</div>' +
    '</div>'
  );
}

export function renderAccountProfileView(profile, savedNote = false) {
  return (
    '<div class="vp-acc-subhd">' +
      '<button type="button" class="vp-acc-back" data-acc-act="back-main" aria-label="Nazad">' + SVG_BACK + '<span>Nazad</span></button>' +
      '<b>Profil korisnika</b>' +
    '</div>' +
    '<div class="vp-acc-body">' +
      '<form class="vp-acc-form" data-acc-form="profile" novalidate>' +
        '<label class="vp-acc-field"><span>Ime ili nadimak</span>' +
          '<input id="vpAccName" name="name" type="text" maxlength="32" autocomplete="nickname" placeholder="npr. Planinar" value="' + escHtml(profile.name) + '"></label>' +
        '<label class="vp-acc-field"><span>SOS kontakt — ime</span>' +
          '<input id="vpAccSosName" name="sosName" type="text" maxlength="32" autocomplete="off" placeholder="npr. Porodica / GSS" value="' + escHtml(profile.sosName) + '"></label>' +
        '<label class="vp-acc-field"><span>SOS kontakt — telefon</span>' +
          '<input id="vpAccSosPhone" name="sosPhone" type="tel" inputmode="tel" maxlength="24" autocomplete="tel" placeholder="npr. +387 61 000 111" value="' + escHtml(profile.sosPhone) + '"></label>' +
        '<p class="vp-acc-hint">Svi podaci ostaju isključivo lokalno na ovom uređaju. SOS telefon automatski popunjava SMS primaoca u kartici Hitno SOS.</p>' +
        (savedNote ? '<div class="vp-acc-ok-note">✓ Profil je spremljen lokalno.</div>' : '') +
        '<button type="submit" class="vp-acc-submit">Spremi profil</button>' +
      '</form>' +
    '</div>'
  );
}

export function renderAccountPrivacyView(resetArmed = false, resetDone = false) {
  return (
    '<div class="vp-acc-subhd">' +
      '<button type="button" class="vp-acc-back" data-acc-act="back-main" aria-label="Nazad">' + SVG_BACK + '<span>Nazad</span></button>' +
      '<b>Privatnost i podaci</b>' +
    '</div>' +
    '<div class="vp-acc-body">' +
      '<div class="vp-acc-priv-list">' +
        '<div class="vp-acc-priv-item"><b>100% lokalno na uređaju</b><p>Tvoj profil, spremljene rute, markeri, offline mape i postavke čuvaju se isključivo u memoriji ovog uređaja (localStorage i IndexedDB).</p></div>' +
        '<div class="vp-acc-priv-item"><b>Bez naloga, oglasa i praćenja</b><p>ViaPeak ne zahtijeva registraciju, ne koristi kolačiće za praćenje, analitiku niti šalje telemetriju na server.</p></div>' +
        '<div class="vp-acc-priv-item"><b>Internet samo na tvoj zahtjev</b><p>Mrežni pozivi se šalju samo kada svjesno preuzimaš mape, tražiš mjesto, računaš online rutu ili otvaraš vremensku prognozu.</p></div>' +
        '<div class="vp-acc-priv-item"><b>GPS i kompas ostaju lokalni</b><p>Lokacija i azimut se obrađuju isključivo u browseru. Koordinate se dijele samo kada sam pokreneš Hitno SOS (SMS ili Podijeli).</p></div>' +
      '</div>' +
      '<div class="vp-acc-reset-box">' +
        '<b>Reset profila i postavki</b>' +
        '<p>Briše lokalni profil i vraća postavke na zadane vrijednosti. Tvoje spremljene rute, markeri, offline mape i kalibracija kompasa ostaju netaknuti.</p>' +
        (resetDone ? '<div class="vp-acc-ok-note">✓ Profil i postavke su vraćeni na zadano.</div>' : '') +
        '<button type="button" class="vp-acc-reset-btn' + (resetArmed ? ' is-armed' : '') + '" data-acc-act="reset-settings">' +
          (resetArmed ? 'Potvrdi brisanje profila i postavki' : 'Očisti profil i postavke') +
        '</button>' +
      '</div>' +
    '</div>'
  );
}
