// ViaPeak — Menu Items Catalog & Builders (Level 5: depends on state, platform, layers, hud-bar, hud, radius-tracks, keyboards, touch-mode)
import { uiState, gLayers, gDispNames, gCrossLatLng } from './state.js';
import { HikePlatform, gOpenInstallApp } from './platform.js';
import { gSelectLayerById, gIsHikingTrailsHighlighted, gToggleHikingTrails } from './layers.js';
import { gUpdateCross } from './hud-bar.js';
import { gMenuClose, gTickHud } from './hud.js';
import { gOpenRadius } from './radius-tracks.js';
import { gOpenSearch } from './keyboards.js';
import { gSetTouchMode } from './touch-mode.js';

let onMenuRender = () => {};
let onApplyTheme = () => {};

export function bindMenuItemsHandlers(handlers = {}) {
  if (typeof handlers.onMenuRender === 'function') onMenuRender = handlers.onMenuRender;
  if (typeof handlers.onApplyTheme === 'function') onApplyTheme = handlers.onApplyTheme;
}

export function gRecMenuItems() {
  if (!rec) return [];
  const dTxt = fmtD(stats(rec.pts).d), tTxt = fmtT(recElapsed()), col = recColor();
  return [
    { ico: 'stop', tone: 'red', t: 'Zaustavi i spremi rutu', s: dTxt + ' · ' + tTxt, cls: 'recStop', fn: () => { gMenuClose(true); recAskStop(); } },
    { ico: rec.paused ? 'play' : 'pause', tone: 'amber', t: rec.paused ? 'Nastavi snimanje' : 'Pauziraj snimanje', s: (rec.paused ? 'Pauzirano · ' : 'Snimanje aktivno · ') + dTxt, cls: 'recAct', fn: () => { recTogglePause(); onMenuRender(); } },
    { ico: 'x', tone: 'red', t: 'Odbaci snimanje', s: 'Prekini bez spremanja', cls: 'recAct', fn: () => { gMenuClose(true); recAskDiscard(); } },
    { ico: 'circleDot', tone: 'slate', t: '<span class="recSw" style="background:' + col.hex + '"></span>Boja rute: ' + col.name, s: 'Promijeni boju traga', cls: 'recAct', fn: () => { recNextColor(); onMenuRender(); } }
  ];
}

export function gMarkMenuItems() {
  if (!uiState.gMarkMode) return [];
  const items = [];
  if (uiState.gMarkDraftPaused && mkDraft) {
    items.push({ ico: 'check', tone: 'green', t: 'Nastavi / Spremi marker', s: mkDraft.name ? '„' + mkDraft.name + '“' : 'Povratak na formu', cls: 'mkAct', fn: () => { gMenuClose(); markForm(mkDraft); } });
    items.push({ ico: 'pin', tone: 'amber', t: 'Promijeni poziciju na mapi', s: uiState.gTouchMode ? 'Dodirni mapu' : 'Pomjeri krstić + OK', cls: 'mkAct', fn: () => { gMenuClose(); locLock = false; markPick(); } });
  } else {
    const mp = HikeMath.resolveFrozenMenuPoint(uiState.gMenuCrossPt, gCrossLatLng()) || gCrossLatLng();
    items.push({ ico: 'pin', tone: 'amber', t: 'Postavi marker pod krstićem', s: fmtLL(mp), cls: 'mkAct', fn: () => {
        gMenuClose(); pickCb = null;
        const nm = gLastPlace && dist(mp, gLastPlace.ll) < 250 ? gLastPlace.name : '';
        markForm({ lat: mp.lat, lng: mp.lng, name: nm });
      } });
    items.push({ ico: 'target', tone: 'green', t: 'Postavi marker na mojoj lokaciji', s: me ? fmtLL(me) : 'Centar mape', cls: 'mkAct', fn: () => { gMenuClose(); pickCb = null; markHere(); } });
  }
  items.push({ ico: 'list', tone: 'slate', t: 'Lista markera (' + MK.length + ')', s: 'Pregled / Idi / Obriši', cls: 'mkAct', fn: () => { gMenuClose(true); markList(); } });
  if (MK.length) items.push({ ico: 'download', tone: 'sky', t: 'Izvezi markere (GPX)', s: MK.length + ' tačaka', cls: 'mkAct', fn: () => { gMenuClose(); exportMarks(); } });
  items.push({ ico: 'x', tone: 'red', t: 'Izađi iz dodavanja markera', s: 'Nazad na kartu', cls: 'toolExit', fn: () => { uiState.gMarkMode = false; uiState.gMarkDraftPaused = false; mkDraft = null; pickCb = null; gMenuClose(); gUpdateCross(); gTickHud(); } });
  return items;
}

export function gMainItems() {
  const list = [];
  if (uiState.gMarkMode) list.push(...gMarkMenuItems());
  const actTool = HikeMath.getActiveToolLabel({ mode, pickCb: !uiState.gMarkMode && !!pickCb, markMode: false, objPick: uiState.gObjPick, calOn });
  if (actTool) {
    if (mode === 'route' && rSegs.length > 0) {
      list.push({ ico: 'list', tone: 'green', t: 'Opcije rute (Prati / Spremi / GPX)', s: fmtD(rSegs.reduce((a, s) => a + s.d, 0)) + ' · ' + rPts.length + ' tačaka', cls: 'mkAct', fn: () => {
          gMenuClose(); routeInfo(); gUpdateCross(); gTickHud();
        } });
    }
    list.push({ ico: 'x', tone: 'red', t: 'Zatvori alat: ' + actTool, s: 'Izađi i očisti mod', cls: 'toolExit', fn: () => {
        mode = null; pickCb = null; uiState.gObjPick = false; if (calOn) calToggle(false);
        resetTools(); info.innerHTML = ''; $('ip').classList.remove('route-dock');
        gMenuClose(); gUpdateCross(); gTickHud();
      } });
  }
  if (navT) {
    list.push({ ico: 'stop', tone: 'red', t: 'Prekini navigaciju', s: navT.name || 'Aktivna ruta', cls: 'toolExit', fn: () => { uiState.gReturnMenu = { stack: uiState.gStack.slice(), idx: uiState.gIdx }; gMenuClose(); navAskStop(); } });
    if (navT.rt) {
      list.push({ ico: navSoundOn ? 'volume' : 'mute', tone: 'sky', t: navSoundOn ? 'Zvuk skretanja: UKLJUČEN' : 'Zvuk skretanja: UTIŠAN', s: 'Samo ton bez glasa · Promijeni', fn: () => { toggleNavSound(); onMenuRender(); } });
    }
  }
  if (rec) list.push(...gRecMenuItems());
  list.push(
    { ico: 'locate', tone: 'green', t: 'Moja lokacija', s: me ? fmtLL(me) : 'Traži GPS', fn: () => { gMenuClose(); locGo(); gUpdateCross(); gTickHud(); } },
    { ico: 'search', tone: 'sky', t: 'Traži mjesto', s: 'Vrhovi, domovi, benzinske, parking…', fn: () => { gMenuClose(); gOpenSearch(); } },
    { ico: 'route', tone: 'green', t: 'Rute i GPX', s: rec ? 'Snimanje aktivno' : 'Planiraj / Snimi / Uvezi', sub: 'routes' },
    { ico: 'pin', tone: 'amber', t: 'Markeri', s: MK.length + ' spremljenih tačaka', sub: 'marks' },
    { ico: 'ruler', tone: 'sky', t: 'Mjerenje', s: 'Udaljenost / Azimut / Visina / Krug', sub: 'measure' },
    { ico: 'mountain', tone: 'green', t: 'Panoramski horizont', s: 'Vrhovi i planine oko tebe · 2.5D', fn: () => { gMenuClose(true); gOpenHorizon(); } },
    { ico: 'sunset', tone: 'amber', t: 'Zalazak sunca', s: 'Izlazak / zalazak · Mrak i sumrak', fn: () => { gMenuClose(true); sunOpen(0); } },
    { ico: 'settings', tone: 'slate', t: 'Podešavanja', s: 'Sloj: ' + gLayers[uiState.gLayIdx].name + (uiState.gTouchMode ? '' : ' · Kompas, ekran'), sub: 'tools' }
  );
  if (!HikePlatform.isStandalone && !HikePlatform.isNative) {
    list.push({
      ico: 'smartphone', tone: 'green',
      t: 'Instaliraj aplikaciju',
      s: HikePlatform.canPrompt ? 'Instaliraj jednim dodirom (offline)' : (HikePlatform.isIOS ? 'Dodaj na početni ekran (iPhone/iPad)' : 'Dodaj na početni ekran · PWA'),
      fn: () => { gMenuClose(); gOpenInstallApp(); }
    });
  }
  if (uiState.gTouchMode) {
    list.push({ ico: 'alert', tone: 'red', t: 'Hitno SOS', s: 'GPS lokacija · Koordinate / SMS / 112', cls: 'sosAct', fn: () => { gMenuClose(); sosOpen(); } });
  }
  return list;
}

export function gSubItems(id) {
  if (id === 'folder') {
    return [
      { ico: 'globe', tone: 'sky', t: 'Offline mape', s: offMenuSubtitle(), fn: () => { gMenuClose(true); offOpen(); } },
      { ico: 'pin', tone: 'amber', t: 'Lista markera', s: MK.length + ' spremljenih tačaka', fn: () => { gMenuClose(true); markList(); } },
      { ico: 'route', tone: 'green', t: 'Spremljene rute', s: 'Prati / Naziv / GPX izvoz', fn: () => { gMenuClose(true); tracksOpen(); } },
      { ico: 'upload', tone: 'slate', t: 'Uvezi GPX fajl', s: 'Iz memorije telefona', fn: () => { gMenuClose(); $('gpxIn').click(); } }
    ];
  }
  if (id === 'cross') {
    const { p, nearNm, subPt } = getCrossMeta();
    if (isTouchCrossUi()) {
      return [
        { grp: 'MJERENJE', span: 2, ico: 'ruler', tone: 'sky', t: 'Mjeri', fn: () => { gMenuClose(); locLock = false; setMode('measure', true); measureAdd(p); gUpdateCross(); gTickHud(); } },
        { grp: 'MJERENJE', span: 2, ico: 'compass', tone: 'sky', t: 'Azimut', fn: () => { gMenuClose(); locLock = false; setMode('bearing', true); bearingTo(p); gUpdateCross(); gTickHud(); } },
        { grp: 'MJERENJE', span: 2, ico: 'circleDot', tone: 'amber', t: 'Radius', fn: () => { gMenuClose(); gOpenRadius(p); } },
        { grp: 'OKOLINA', span: 2, ico: 'pin', tone: 'amber', t: 'Marker', cls: 'mkAct', fn: () => { gMenuClose(); markForm({ lat: p.lat, lng: p.lng, name: nearNm }); } },
        { grp: 'OKOLINA', span: 2, ico: 'horizon', tone: 'sky', t: 'Horizont', fn: () => { gMenuClose(true); gOpenHorizon(p, nearNm); } },
        { grp: 'OKOLINA', span: 2, ico: 'search', tone: 'slate', t: 'Traži', fn: () => { gMenuClose(); gOpenSearch(); } },
        { grp: 'VOĐENJE', span: 3, ico: 'routePlan', tone: 'sky', t: 'Planiraj', fn: () => { gMenuClose(); locLock = false; if (typeof gOpenRoutePlan === 'function') gOpenRoutePlan({ startPt: { lat: p.lat, lng: p.lng, label: nearNm } }); } },
        { grp: 'VOĐENJE', span: 3, ico: 'nav', tone: 'sky', t: 'Vrati me', fn: () => { gMenuClose(); navTo(p, nearNm || 'Tačka s karte'); gUpdateCross(); gTickHud(); } },
        { grp: 'VOĐENJE', span: 3, prio: 'pri', ico: 'routeTo', tone: 'green', t: 'Ruta do ovdje', fn: () => { routeToPoint(p, nearNm); } },
        { grp: 'VOĐENJE', span: 3, prio: 'hi', ico: 'elevation', tone: 'green', t: 'Info tačke', fn: () => { gMenuClose(); locLock = false; setMode('elev', true); elevAt(p); gUpdateCross(); gTickHud(); } }
      ];
    }
    return [
      { ico: 'pin', tone: 'amber', t: 'Dodaj marker ovdje', s: nearNm || subPt, cls: 'mkAct', fn: () => { gMenuClose(); markForm({ lat: p.lat, lng: p.lng, name: nearNm }); } },
      { ico: 'routeTo', tone: 'green', t: 'Ruta do ovdje', s: me ? 'Od tebe · ' + subPt : 'Od moje lokacije (GPS)', fn: () => { routeToPoint(p, nearNm); } },
      { ico: 'routePlan', tone: 'sky', t: 'Planiraj rutu odavde', s: 'Po stazi / Prava linija · Tačka A', fn: () => { gMenuClose(); locLock = false; if (typeof gOpenRoutePlan === 'function') gOpenRoutePlan({ startPt: { lat: p.lat, lng: p.lng, label: nearNm } }); } },
      { ico: 'nav', tone: 'sky', t: 'Vrati me do ove tačke', s: 'Navigacija strelicom', fn: () => { gMenuClose(); navTo(p, nearNm || 'Tačka s karte'); gUpdateCross(); gTickHud(); } },
      { ico: 'elevation', tone: 'green', t: 'Info tačke', s: 'Visina, nagib, sunce i koordinate (offline)', fn: () => { gMenuClose(); locLock = false; setMode('elev', true); elevAt(p); gUpdateCross(); gTickHud(); } },
      { ico: 'ruler', tone: 'sky', t: 'Mjeri udaljenost odavde', s: 'Početna tačka mjerenja', fn: () => { gMenuClose(); locLock = false; setMode('measure', true); measureAdd(p); gUpdateCross(); gTickHud(); } },
      { ico: 'compass', tone: 'sky', t: me ? 'Azimut (GPS → ovdje)' : 'Azimut odavde', s: me ? 'Od moje lokacije · ' + subPt : 'Postavlja tačku A · izaberi cilj B', fn: () => { gMenuClose(); locLock = false; setMode('bearing', true); bearingTo(p); gUpdateCross(); gTickHud(); } },
      { ico: 'circleDot', tone: 'amber', t: 'Radius odavde', s: 'Geodetski krug, reljef (DEM) i markeri', fn: () => { gMenuClose(); gOpenRadius(p); } },
      { ico: 'horizon', tone: 'sky', t: 'Pogled sa ove tačke', s: '360° horizont vrhova i planina', fn: () => { gMenuClose(true); gOpenHorizon(p, nearNm); } },
      { ico: 'search', tone: 'slate', t: 'Traži mjesto', s: 'Vrhovi, domovi, benzinske, parking…', fn: () => { gMenuClose(); gOpenSearch(); } }
    ];
  }
  if (id === 'measure') {
    const pi = HikeMath.getRouteProfile(rtProfVal);
    const rSnap = typeof gGetRadiusSnapshot === 'function' ? gGetRadiusSnapshot() : null;
    const rAct = Boolean(rSnap && rSnap.active && rSnap.metrics);
    return [
      { ico: 'ruler', tone: 'sky', t: 'Mjeri udaljenost', s: uiState.gTouchMode ? 'Udaljenost, površina i profil (DEM)' : 'Krstić + OK · Udaljenost / površina', fn: () => { gMenuClose(); locLock = false; setMode('measure', true); prof.style.display = 'none'; if (typeof gOpenMeasureStandby === 'function') gOpenMeasureStandby(); else info.innerHTML = ''; gUpdateCross(); gTickHud(); } },
      { ico: 'compass', tone: 'sky', t: 'Azimut', s: me ? 'GPS → cilj · pravi/magnetni i LOS' : 'A → B · pravi/magnetni i LOS', fn: () => { gMenuClose(); locLock = false; setMode('bearing', true); prof.style.display = 'none'; if (typeof gOpenBearingStandby === 'function') gOpenBearingStandby(); else info.innerHTML = ''; gUpdateCross(); gTickHud(); } },
      { ico: 'mountain', tone: 'green', t: 'Info tačke', s: uiState.gTouchMode ? 'Dodirni tačku na karti' : 'Krstić + OK · Offline DEM', fn: () => { gMenuClose(); locLock = false; setMode('elev', true); info.innerHTML = ''; prof.style.display = 'none'; gUpdateCross(); gTickHud(); } },
      { ico: 'circleDot', tone: 'amber', t: 'Radius' + (rAct ? ' · ' + rSnap.metrics.radiusText : ''), s: rAct ? (rSnap.originMode === 'gps' ? 'Aktivan · GPS centar' : 'Aktivan · Ručni centar') : 'Geodetski krug, reljef (DEM) i markeri', fn: () => { gMenuClose(); gOpenRadius(); } },
      { ico: 'sliders', tone: 'slate', t: 'Profil rute: ' + pi.short, s: 'Staza / Pješke / Auto', fn: () => { rtProfNext(false); onMenuRender(); } },
      { ico: 'route', tone: 'green', t: 'Planiraj rutu', s: 'Po stazi / Prava linija · Profil visine', fn: () => { gMenuClose(); locLock = false; if (typeof gOpenRoutePlan === 'function') gOpenRoutePlan(); } }
    ];
  }
  if (id === 'cal') {
    const sky = gSkyOpts();
    const skySub = sky.opts.length ? (sky.isDay ? 'Dan · ' : 'Noć · ') + sky.opts.map(o => o.lbl).join(' / ') : 'Dostupno kad je vedro';
    const remOn = typeof gCalPillHidePerm === 'undefined' ? true : !gCalPillHidePerm;
    return [
      { ico: 'nav', tone: 'green', t: 'Po smjeru' + (mapRot ? ' ✓' : ''), s: 'Rotira kartu prema kretanju', fn: () => { compassListen(); setMapRot(true); onMenuRender(); gTickHud(); } },
      { ico: 'compass', tone: 'sky', t: 'Po sjeveru' + (!mapRot ? ' ✓' : ''), s: 'Sjever fiksno gore', fn: () => { if (typeof gAlignNorth === 'function') gAlignNorth(); else setMapRot(false); onMenuRender(); gTickHud(); } },
      { ico: 'sliders', tone: 'slate', t: 'Standardna / ručna kalibracija', s: 'Senzor ili fino podešavanje po 1°', fn: () => { gMenuClose(); uiState.gObjPick = false; calToggle(true); gUpdateCross(); } },
      { ico: 'footprints', tone: 'green', t: 'Poravnaj po hodanju', s: 'Hodaj ravno 30–50 m (šuma / oblačno)', fn: () => { gMenuClose(); uiState.gObjPick = false; calToggle(true); setTimeout(() => calWalk(), 80); } },
      { ico: 'target', tone: 'amber', t: 'Poravnaj po objektu (krstić)', s: 'Nanišani poznat objekat + OK', fn: () => {
          gMenuClose(); uiState.gObjPick = true; calToggle(true); locLock = false;
          $('calHint').textContent = 'Pomjeri krstić (▲▼◄►) na poznat objekat na mapi i pritisni OK.';
          gUpdateCross(); gTickHud();
        } },
      { ico: 'sun', tone: 'amber', t: 'Po Suncu / Mjesecu / Sjevernjači', s: skySub, fn: () => { gMenuClose(); uiState.gObjPick = false; calToggle(true); setTimeout(() => calSky(0), 80); } },
      { ico: 'bell', tone: 'sky', t: 'Podsjetnik „Poravnaj kompas“: ' + (remOn ? 'DA ✓' : 'NE'), s: 'Poruka na glavnom ekranu', fn: () => { if (typeof gToggleCalPillReminder === 'function') gToggleCalPillReminder(); onMenuRender(); } },
      { ico: 'settings', tone: 'slate', t: 'Napredna kalibracija', s: 'Deklinacija / Reset na 0°', sub: 'cal_adv' }
    ];
  }
  if (id === 'cal_adv') {
    const sky = gSkyOpts();
    const skySub = sky.opts.length ? (sky.isDay ? 'Dan · ' : 'Noć · ') + sky.opts.map(o => o.lbl).join(' / ') : 'Nedostupno';
    return [
      { ico: 'sun', tone: 'amber', t: 'Prema nebeskim tijelima', s: skySub, fn: () => { gMenuClose(); uiState.gObjPick = false; calToggle(true); setTimeout(() => calSky(0), 80); } },
      { ico: 'footprints', tone: 'green', t: 'Poravnaj po hodanju', s: 'Hodaj ravno 30–50 m', fn: () => { gMenuClose(); uiState.gObjPick = false; calToggle(true); setTimeout(() => calWalk(), 80); } },
      { ico: 'compass', tone: 'sky', t: 'Deklinacija ' + (declOn ? '✓' : '✗'), s: (declDeg >= 0 ? '+' : '−') + Math.abs(declDeg).toFixed(1) + '°', fn: () => { toggleDecl(); onMenuRender(); } },
      { ico: 'refresh', tone: 'slate', t: 'Vrati kompas na 0°', s: 'Reset poravnanja', fn: () => { calReset(); onMenuRender(); } }
    ];
  }
  if (id === 'routes') {
    const pi = HikeMath.getRouteProfile(rtProfVal);
    return [
      ...(rec ? gRecMenuItems() : [{ ico: 'record', tone: 'red', t: 'Snimaj rutu', s: 'Nova GPS ruta', fn: () => { gMenuClose(true); recAskStart(); } }]),
      { ico: 'folder', tone: 'green', t: 'Spremljene rute', s: 'Prati / Naziv / GPX', fn: () => { gMenuClose(true); tracksOpen(); } },
      { ico: 'upload', tone: 'sky', t: 'Uvezi GPX fajl', s: 'Iz memorije telefona', fn: () => { gMenuClose(); $('gpxIn').click(); } },
      { ico: 'sliders', tone: 'slate', t: 'Profil rute: ' + pi.short, s: 'Staza / Pješke / Auto', fn: () => { rtProfNext(false); onMenuRender(); } },
      { ico: 'route', tone: 'green', t: 'Planiraj rutu', s: 'Po stazi / Prava linija · Profil visine', fn: () => { gMenuClose(); locLock = false; if (typeof gOpenRoutePlan === 'function') gOpenRoutePlan(); } },
      { ico: 'nav', tone: 'sky', t: 'Vrati me do…', s: 'Navigacija do tačke', fn: () => { gMenuClose(true); navOpen(); } }
    ];
  }
  if (id === 'marks') {
    const locked = HikeMath.resolveFrozenMenuPoint(uiState.gMenuCrossPt, gCrossLatLng()) || gCrossLatLng();
    const mp = L.latLng(locked.lat, locked.lng);
    return [
      { ico: 'pin', tone: 'amber', t: !locLock ? 'Označi pod krstićem' : 'Označi moju lokaciju', s: !locLock ? (gLastPlace && dist(mp, gLastPlace.ll) < 250 ? gLastPlace.name : 'Tačka u centru') : 'Trenutna GPS pozicija', fn: () => {
          gMenuClose(true);
          if (!locLock) {
            const nm = gLastPlace && dist(mp, gLastPlace.ll) < 250 ? gLastPlace.name : '';
            markForm({ lat: mp.lat, lng: mp.lng, name: nm });
          } else { markHere(); }
        } },
      { ico: 'target', tone: 'green', t: 'Marker na mapi', s: uiState.gTouchMode ? 'Dodir na mapu' : 'Pomjeri krstić + OK', fn: () => {
          if (!uiState.gTouchMode && !locLock && gLastPlace && dist(mp, gLastPlace.ll) < 300) {
            gMenuClose(true); markForm({ lat: mp.lat, lng: mp.lng, name: gLastPlace.name });
          } else {
            gMenuClose(); locLock = false; markPick(); gUpdateCross(); gTickHud();
          }
        } },
      { ico: 'list', tone: 'sky', t: 'Lista markera', s: MK.length + ' spremljenih', fn: () => { gMenuClose(true); markList(); } }
    ];
  }
  if (id === 'layers') {
    const items = gLayers.map((lay, i) => ({
      ico: i === uiState.gLayIdx ? 'check' : 'layers',
      tone: i === uiState.gLayIdx ? 'green' : 'sky',
      t: lay.name + (i === uiState.gLayIdx ? ' ✓' : ''),
      s: lay.desc || 'Osnovna karta',
      cls: i === uiState.gLayIdx ? 'mkAct' : '',
      fn: () => {
        gSelectLayerById(lay.id, true);
        gMenuClose();
      }
    }));
    const htOn = gIsHikingTrailsHighlighted();
    items.push({
      ico: 'route',
      tone: htOn ? 'amber' : 'slate',
      t: 'Planinarske staze: ' + (htOn ? 'Istaknute ✓' : 'Diskretne'),
      s: htOn ? 'Alpska Topo · Žuta podloga staza' : 'Alpska Topo · Diskretne crtice (standard)',
      cls: htOn ? 'mkAct' : '',
      fn: () => {
        gToggleHikingTrails();
        onMenuRender();
      }
    });
    return items;
  }
  if (id === 'tools') {
    const isNight = uiState.gThemeId === 'night';
    const items = [
      { ico: 'globe', tone: 'sky', t: 'Offline mape', s: offMenuSubtitle(), fn: () => { gMenuClose(true); offOpen(); } },
      { ico: 'layers', tone: 'sky', t: 'Sloj karte: ' + gLayers[uiState.gLayIdx].name, s: 'Osnovna karta i planinarske staze', sub: 'layers' },
      {
        ico: isNight ? 'moon' : 'sun',
        tone: isNight ? 'amber' : 'sky',
        t: 'Tema prikaza: ' + (isNight ? 'Noć ✓' : 'Dan'),
        s: isNight ? 'Alpski škriljac · prebaci na Dan' : 'Alpski Dan · prebaci na Noć',
        cls: isNight ? 'mkAct' : '',
        fn: () => {
          onApplyTheme(isNight ? 'day' : 'night', true);
          onMenuRender();
        }
      }
    ];
    items.push(
      { ico: 'compass', tone: 'sky', t: 'Kompas i orijentacija', s: (mapRot ? 'Po smjeru' : 'Po sjeveru') + (hdgOff ? ' · ' + fmtSign(hdgOff) : ''), sub: 'cal' },
      { ico: 'hand', tone: 'green', t: 'Upravljanje: ' + (uiState.gTouchMode ? 'Slobodan dodir' : 'Rukavice (tipke)'), s: 'Cijeli ekran / tipke za rukavice', fn: () => { gSetTouchMode(!uiState.gTouchMode); } },
      { ico: 'sun', tone: 'amber', t: 'Ekran karte: ' + gDispNames[uiState.gDispMode], s: 'Standard / Sunce (kontrast)', fn: () => {
          uiState.gDispMode = (uiState.gDispMode + 1) % gDispNames.length;
          document.body.classList.toggle('g-sun', uiState.gDispMode === 1);
          onMenuRender();
        } },
      { ico: 'bulb', tone: 'amber', t: 'Ekran uvijek upaljen: ' + (gKeepAwake ? 'DA ✓' : 'NE'), s: 'Ne gasi ekran tokom hoda / rute', fn: () => { toggleKeepAwake(); onMenuRender(); } },
      { ico: 'moon', tone: 'sky', t: 'Auto-OLED štednja (45 s): ' + (gAutoOled ? 'DA ✓' : 'NE'), s: 'Crni ekran tokom staze/snimanja · Drži NAZAD', fn: () => { toggleAutoOled(); onMenuRender(); } },
      { ico: 'car', tone: 'sky', t: 'Auto-zum pri vožnji: ' + (gAutoZoom ? 'DA ✓' : 'NE'), s: 'Zumira kartu po brzini auta i skretanju', fn: () => { toggleAutoZoom(); onMenuRender(); } },
      { ico: 'maximize', tone: 'slate', t: gIsFs() ? 'Izađi iz punog ekrana' : 'Puni ekran', s: gCanFs() ? 'Sakrij traku browsera' : 'iOS: Dodaj na početni', fn: () => { gToggleFs(); onMenuRender(); } },
      { ico: 'save', tone: 'slate', t: 'Backup podataka', s: 'Izvoz / Uvoz JSON (rute i markeri)', fn: () => { gMenuClose(true); backupOpen(); } },
      { ico: 'eraser', tone: 'red', t: 'Obriši crteže', s: 'Očisti mjerenja i rute sa karte', fn: () => { gMenuClose(); clearDrawings(); gUpdateCross(); gTickHud(); } }
    );
    return items;
  }
  return gMainItems();
}

function isTouchCrossUi() {
  return typeof document !== 'undefined' && document.body && document.body.classList.contains('g-touch');
}

function getCrossMeta() {
  const top = uiState.gStack[uiState.gStack.length - 1];
  const locked = HikeMath.resolveFrozenMenuPoint((top && top.pt) || uiState.gMenuCrossPt, gCrossLatLng()) || gCrossLatLng();
  const p = L.latLng(locked.lat, locked.lng);
  const nearNm = gLastPlace && gLastPlace.ll && dist(p, gLastPlace.ll) < 250 ? String(gLastPlace.name || '').trim() : '';
  const hasGps = !!(me && Number.isFinite(me.lat) && Number.isFinite(me.lng));
  const dM = hasGps ? dist(me, p) : NaN;
  const bDeg = hasGps ? bearing(me, p) : NaN;
  const gpsSub = Number.isFinite(dM) && Number.isFinite(bDeg) ? fmtD(dM) + ' · ' + brg(bDeg) : '';
  const llTxt = Number.isFinite(p.lat) && Number.isFinite(p.lng) ? fmtLL(p) : '';
  const subPt = gpsSub || llTxt;
  const hdrSub = nearNm && gpsSub ? nearNm + ' · ' + gpsSub : gpsSub ? gpsSub : nearNm ? nearNm + (llTxt ? ' · ' + llTxt : '') : llTxt;
  return { p, nearNm, subPt, hdrSub };
}

export function gCurMenu() {
  if (!uiState.gStack.length) return { id: 'main', title: 'MENI', sub: '', items: gMainItems() };
  const top = uiState.gStack[uiState.gStack.length - 1];
  const touchCross = top.id === 'cross' && isTouchCrossUi();
  return {
    id: top.id,
    title: touchCross ? 'TAČKA NA KARTI' : top.title,
    sub: touchCross ? getCrossMeta().hdrSub : '',
    items: gSubItems(top.id)
  };
}
