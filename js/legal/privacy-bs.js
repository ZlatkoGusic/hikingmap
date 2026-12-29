// ViaPeak — Natural Bosnian Legal Translation for Privacy Policy (/privacy, 0 imports, 1:1 with EN)
export const PRIVACY_BS = Object.freeze({
  title: 'Politika privatnosti · ViaPeak',
  aria: {
    langAria: 'Jezik',
    tocAria: 'Sadržaj stranice'
  },
  ui: {
    back: '← ViaPeak',
    title: 'Politika privatnosti',
    effective: 'Na snazi od: 29. decembra 2026.',
    otherLink: 'Uslovi korištenja',
    lead: 'ViaPeak radi prvenstveno lokalno na vašem uređaju, bez obaveze otvaranja naloga. Ne prikazujemo oglase, ne koristimo alate za praćenje i ne prodajemo podatke korisnika.',
    tocTitle: 'Sadržaj',
    'toc.controller': 'Voditelj obrade i opseg',
    'toc.local-first': 'Podaci na vašem uređaju',
    'toc.location': 'Lokacija, senzori i SOS',
    'toc.third-party': 'Vanjski online servisi',
    'toc.account': 'Opcioni nalog i Cloud Sync',
    'toc.payments': 'Plaćanja i naplata',
    'toc.legal-basis': 'Pravni osnovi (GDPR)',
    'toc.deletion': 'Čuvanje i brisanje naloga',
    'toc.rights': 'Vaša prava privatnosti',
    'toc.security': 'Prenosi i sigurnost',
    'toc.children': 'Privatnost djece',
    'toc.contact': 'Izmjene i kontakt',
    footCopy: 'ViaPeak · viapeak.app',
    footOther: 'Uslovi korištenja'
  },
  sections: {
    controller:
      '<h2>1. Voditelj obrade i opseg</h2>' +
      '<p>Ova politika objašnjava kako ViaPeak postupa sa ličnim i tehničkim podacima u web aplikaciji na <a href="https://viapeak.app">viapeak.app</a> te u budućim Android i iOS aplikacijama.</p>' +
      '<p>ViaPeak je voditelj obrade za lične podatke koji se obrađuju direktno putem naših servisa. Za pitanja o privatnosti, pristup podacima ili zahtjeve za brisanje pišite na <a href="mailto:support@viapeak.app">support@viapeak.app</a>.</p>',

    'local-first':
      '<h2>2. Podaci na vašem uređaju</h2>' +
      '<p>Osnovne funkcije ViaPeaka rade u potpunosti na vašem uređaju bez registracije. Korištenjem standardne memorije preglednika i uređaja (<code>localStorage</code>, <code>IndexedDB</code> i <code>Cache API</code>), aplikacija lokalno čuva:</p>' +
      '<ul>' +
        '<li>Ime ili nadimak, ime i broj telefona za hitni SOS kontakt, odabrani jezik, temu Dan ili Noć, sloj karte, profil rute, tempo hoda, zvučne postavke i kalibraciju kompasa.</li>' +
        '<li>Snimljene GPS staze, planirane rute, sačuvane markere, nedavne pretrage te GPX i JSON sigurnosne kopije koje sami uvozite ili izvozite.</li>' +
        '<li>Preuzete offline pakete mapa, uključujući vektorske pločice (MVT), visinske DEM podatke, fontove i keširane fajlove aplikacije.</li>' +
      '</ul>' +
      '<p>ViaPeak ne sadrži oglase, reklamne SDK-ove, kolačiće trećih strana niti bihevioralnu analitiku. Lične podatke nikada ne prodajemo niti iznajmljujemo.</p>',

    location:
      '<h2>3. Lokacija, senzori uređaja i Hitno SOS</h2>' +
      '<p>Kada odobrite pristup lokaciji, ViaPeak lokalno čita GPS koordinate, brzinu, smjer kretanja, nadmorsku visinu i tačnost signala. Ovi podaci služe isključivo za prikaz vaše pozicije na karti, navođenje tokom rute, upozorenje pri skretanju sa puta, procjenu Zone povratka, snimanje GPX staza i pripremu SOS poruke. Aplikacija ne prati lokaciju u pozadini i ne šalje vaše GPS zapise na naše servere.</p>' +
      '<p>Podaci magnetometra, akcelerometra i orijentacije uređaja obrađuju se isključivo u radnoj memoriji uređaja radi rada kompasa, rotacije karte po smjeru, nebeske kalibracije i 2.5D Horizonta vrhova.</p>' +
      '<p>Pokretanjem funkcije Hitno SOS vaše koordinate, visina i vrijeme oblikuju se lokalno i prosljeđuju u nativnu aplikaciju za <code>sms:</code> ili <code>tel:</code>, sistemski meni za dijeljenje ili međuspremnik. Poruke šalje direktno vaš uređaj putem mobilnog operatera, bez prolaska kroz ViaPeak servere.</p>',

    'third-party':
      '<h2>4. Vanjski online servisi</h2>' +
      '<p>Dok je uređaj offline, ViaPeak ne šalje nikakve mrežne zahtjeve. Kada ste online i učitavate karte, pretražujete mjesta, računate rute, provjeravate prognozu ili preuzimate offline regije, uređaj komunicira sa nezavisnim servisima navedenim ispod. Prenose se samo tehnički podaci potrebni za izvršenje zahtjeva (koordinate, indeksi pločica, upit pretrage, <code>accept-language</code>, IP adresa i user-agent), nikada vaš lokalni profil ili SOS kontakt.</p>' +
      '<table class="lp-table">' +
        '<thead><tr><th>Servis</th><th>Svrha i poslani podaci</th></tr></thead>' +
        '<tbody>' +
          '<tr><td>Cloudflare</td><td>Web hosting, CDN, DNS, sigurnosno filtriranje te (kada opcioni Cloud Sync bude aktivan) Cloudflare D1 i R2 pohrana.</td></tr>' +
          '<tr><td>OpenStreetMap, OpenFreeMap, AWS Terrarium SRTM DEM i satelitski izvori</td><td>Vektorske pločice karte, visinski DEM podaci, fontovi karte i opcioni satelitski snimci.</td></tr>' +
          '<tr><td>Valhalla, OSRM i BRouter</td><td>Proračun planinarskih, pješačkih i cestovnih ruta te uputa za skretanje između odabranih tačaka.</td></tr>' +
          '<tr><td>Nominatim i Photon</td><td>Pretraga lokacija i obrnuto geokodiranje naziva naselja tokom auto navigacije.</td></tr>' +
          '<tr><td>Open-Meteo (ICON, ECMWF, ALADIN) i Wikidata</td><td>Višemodelna planinska vremenska prognoza i podaci o vrhovima za 2.5D Horizont.</td></tr>' +
        '</tbody>' +
      '</table>',

    account:
      '<h2>5. Opcioni nalog i Cloud Sync</h2>' +
      '<p>Offline navigaciju u ViaPeaku možete koristiti bez otvaranja naloga. Ako u budućnosti odlučite otvoriti opcioni nalog i uključiti Cloud Sync, obrađivat ćemo vašu email adresu i identifikator prijave putem Google OAuth-a ili jednokratnog 6-cifrenog koda poslanog putem servisa Resend.</p>' +
      '<p>Da bi status vašeg naloga radio i bez mobilnog signala u planini, aplikacija lokalno čuva kriptografski potpisan 30-dnevni offline JWT token. Markeri, postavke te GPX i GeoJSON staze koje odaberete sinhronizovati između uređaja čuvaju se u bazama Cloudflare D1 i R2.</p>' +
      '<p><strong>Google API Services User Data Policy (Limited Use):</strong> Korištenje i prenos informacija primljenih putem Google API-ja strogo poštuje pravila Google API Services User Data Policy, uključujući zahtjeve <em>Limited Use</em>. Prijava putem Googlea traži isključivo osnovni identitet naloga i email adresu radi prijave u ViaPeak. Nikada ne tražimo pristup Gmailu, Google Driveu, Kontaktima niti drugim Google Workspace podacima, i nikada ih ne koristimo za oglase niti obuku AI modela.</p>',

    payments:
      '<h2>6. Plaćanja i procesori naplate</h2>' +
      '<p>Kada budu dostupne plaćene ViaPeak PRO pretplate, naplatu će obrađivati isključivo ovlašteni platformski procesori. Web pretplate prodaje i obrađuje <strong>Polar</strong> kao naš <strong>Merchant of Record</strong>, koji vodi naplatu, obračun PDV-a i poreza, fakture i sigurnost plaćanja. Mobilne pretplate naplaćuju se nativno putem Google Play Billinga na Androidu i Apple App Store In-App Purchase sistema na iOS-u.</p>' +
      '<p>ViaPeak nikada ne prikuplja, ne vidi niti pohranjuje brojeve platnih kartica ili bankovne podatke. Primamo isključivo neosjetljiv status pretplate (nivo plana, aktivno ili isteklo stanje, datum obnove ili isteka i kanal naplate).</p>',

    'legal-basis':
      '<h2>7. Pravni osnovi obrade (GDPR)</h2>' +
      '<p>Tamo gdje se primjenjuje GDPR ili srodni evropski propisi o zaštiti podataka, lične podatke obrađujemo na osnovu tri pravna temelja iz člana 6:</p>' +
      '<ul>' +
        '<li>Izvršenje ugovora (čl. 6(1)(b)) radi pružanja zatraženih navigacionih usluga, opcionog Cloud Synca i aktivnih PRO pretplata.</li>' +
        '<li>Privola (čl. 6(1)(a)) za pristup preciznoj GPS lokaciji, senzorima orijentacije i otvaranje opcionog naloga. Dozvole možete povući u postavkama preglednika ili operativnog sistema u svakom trenutku.</li>' +
        '<li>Legitimni interes (čl. 6(1)(f)) radi očuvanja stabilnosti servisa, sprečavanja automatizovane zloupotrebe API-ja i održavanja sigurnosnih zapisa.</li>' +
      '</ul>',

    deletion:
      '<h2>8. Rok čuvanja i brisanje naloga</h2>' +
      '<p>Lokalni podaci ostaju na vašem uređaju samo dok ih sami ne uklonite. Lokalni profil i postavke možete resetovati u bilo kojem trenutku u <strong>Akaunt → Privatnost</strong>, a sve lokalne staze, markere i offline mape izbrisati kroz postavke memorije preglednika ili uređaja, odnosno deinstalacijom aplikacije.</p>' +
      '<p>Podaci opcionog naloga i Cloud Synca čuvaju se samo dok je nalog aktivan. U skladu sa pravilima Google Play Data Safety i Apple App Store 5.1.1(v), trajno brisanje naloga i svih sinhronizovanih podataka (email adresa, identifikatori prijave, sinhronizovani markeri, postavke te GPX i GeoJSON staze) bit će dostupno direktno u aplikaciji čim nalozi budu aktivirani, a brisanje možete zatražiti u svakom trenutku slanjem emaila sa registrovane adrese na <a href="mailto:support@viapeak.app?subject=Account%20Deletion%20Request">support@viapeak.app</a> sa naslovom „Account Deletion Request“.</p>' +
      '<p>Potvrđeni zahtjevi za brisanje izvršavaju se trajno u roku od 30 dana. Zakonske poreske fakture i evidencije plaćanja zasebno čuva ovlašteni Merchant of Record ili prodavnica aplikacija (Polar, Google Play ili Apple) u skladu sa poreskim propisima. Prije brisanja naloga potrebno je otkazati aktivnu pretplatu u nadležnom portalu naplate.</p>',

    rights:
      '<h2>9. Vaša prava privatnosti</h2>' +
      '<p>U skladu sa GDPR-om (EU/EEA i Ujedinjeno Kraljevstvo), zakonom o zaštiti ličnih podataka Bosne i Hercegovine i srodnim propisima, imate pravo zatražiti pristup svojim podacima, ispravku netačnih podataka, brisanje, ograničenje obrade, prenosivost podataka (uključujući samostalni GPX i JSON izvoz ugrađen u ViaPeak), uložiti prigovor na obradu te povući privolu u svakom trenutku bez utjecaja na zakonitost prethodne obrade. Također imate pravo podnijeti pritužbu nadležnom tijelu za zaštitu ličnih podataka.</p>' +
      '<p>Za stanovnike Kalifornije prema zakonima CCPA i CPRA: ViaPeak ne prodaje lične podatke, ne dijeli ih radi ciljanog oglašavanja i ne diskriminiše korisnike koji ostvaruju svoja prava. Sve zahtjeve možete poslati na <a href="mailto:support@viapeak.app">support@viapeak.app</a>.</p>',

    security:
      '<h2>10. Međunarodni prenosi i sigurnost</h2>' +
      '<p>Sva komunikacija između ViaPeaka i online servisa zaštićena je TLS/HTTPS enkripcijom u prenosu. Budući da Cloudflare i otvoreni kartografski i meteorološki servisi rade globalno, tehnički zahtjevi i opcioni Cloud Sync zapisi mogu se obrađivati izvan zemlje vašeg boravišta uz odgovarajuće pravne mjere zaštite, uključujući standardne ugovorne klauzule Evropske unije (SCC) gdje je primjenjivo. Čuvanjem historije kretanja lokalno na uređaju izloženost podataka svedena je na minimum.</p>',

    children:
      '<h2>11. Privatnost djece</h2>' +
      '<p>ViaPeak nije namijenjen djeci mlađoj od 13 godina, odnosno mlađoj od 16 godina u državama EEA i Ujedinjenog Kraljevstva gdje vrijedi viša dobna granica digitalne saglasnosti, u skladu sa propisima COPPA i GDPR članom 8. Svjesno ne prikupljamo lične podatke djece. Ako ste roditelj ili staratelj i smatrate da je dijete dostavilo lične podatke ViaPeaku, pišite na <a href="mailto:support@viapeak.app">support@viapeak.app</a> i uklonit ćemo ih bez odlaganja.</p>',

    contact:
      '<h2>12. Izmjene i kontakt</h2>' +
      '<p>Ovu politiku možemo ažurirati prilikom uvođenja novih mogućnosti poput Cloud Synca ili mobilnih aplikacija, odnosno usljed izmjena propisa. Kod značajnih izmjena ažurirat ćemo datum stupanja na snagu na vrhu stranice i prikazati obavijest u aplikaciji.</p>' +
      '<p>Kontakt: <a href="mailto:support@viapeak.app">support@viapeak.app</a> · Web: <a href="https://viapeak.app">viapeak.app</a></p>'
  }
});
