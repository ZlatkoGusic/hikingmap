// ViaPeak — Bosnian Translation Bundle for Privacy Policy (/privacy, 0 imports, 1:1 with EN)
export const PRIVACY_BS = Object.freeze({
  title: 'ViaPeak — Politika privatnosti',
  aria: {
    langAria: 'Jezik',
    tocAria: 'Sadržaj stranice'
  },
  ui: {
    back: '← Nazad u ViaPeak',
    brand: 'ViaPeak · Pravne info',
    kicker: 'Politika privatnosti',
    title: 'ViaPeak — Politika privatnosti',
    lead: 'ViaPeak je projektovan kao local-first i offline-first aplikacija za planinarenje, topografske mape i GPS navigaciju. Tvoje rute, markeri i offline mape ostaju na tvom uređaju, bez reklama i bez praćenja trećih strana.',
    effective: 'Datum stupanja na snagu: <strong>29. decembar 2026.</strong>',
    contactMeta: 'Kontakt: <a href="mailto:support@viapeak.app">support@viapeak.app</a>',
    otherLink: 'Uslovi korištenja →',
    tocTitle: 'Sadržaj',
    'toc.controller': '1. Voditelj obrade i kontakt',
    'toc.local-first': '2. Lokalni podaci',
    'toc.location': '3. Lokacija, senzori i SOS',
    'toc.third-party': '4. Online procesori',
    'toc.account': '5. Opcioni nalog i OAuth',
    'toc.payments': '6. Plaćanja i pretplate',
    'toc.legal-basis': '7. Pravni osnovi (GDPR)',
    'toc.deletion': '8. Čuvanje i brisanje',
    'toc.rights': '9. Tvoja prava',
    'toc.security': '10. Prenosi i sigurnost',
    'toc.children': '11. Privatnost djece',
    'toc.contact': '12. Izmjene i kontakt',
    footCopy: '© 2026 ViaPeak · Lokalna navigacija',
    footApp: 'Otvori aplikaciju',
    footOther: 'Uslovi korištenja'
  },
  sections: {
    controller:
      '<h2>1. Voditelj obrade, opseg i kontakt</h2>' +
      '<p>Ova Politika privatnosti objašnjava kako <strong>ViaPeak</strong> (dostupan kao web PWA aplikacija na <a href="https://viapeak.app">https://viapeak.app</a> i buduće nativne Android i iOS mobilne aplikacije) obrađuje lične i tehničke podatke.</p>' +
      '<p>ViaPeak je voditelj obrade za lične podatke koji se obrađuju direktno putem ViaPeak servisa. Za sva pitanja o privatnosti, pristup podacima ili zahtjeve za brisanje piši na <a href="mailto:support@viapeak.app">support@viapeak.app</a>.</p>',

    'local-first':
      '<h2>2. Local-First i Offline-First arhitektura</h2>' +
      '<p>Osnovne funkcije ViaPeaka rade isključivo na tvom uređaju bez otvaranja naloga. Putem memorije preglednika/uređaja (<strong>localStorage</strong>, <strong>IndexedDB</strong> i <strong>Cache API</strong>), ViaPeak lokalno čuva:</p>' +
      '<ul>' +
        '<li><strong>Lokalni profil i postavke:</strong> Opciono ime ili nadimak, ime i telefon hitnog SOS kontakta, odabrani jezik, temu Dan/Noć, sloj karte, profil rute, tempo hoda, zvuk i kalibraciju kompasa.</li>' +
        '<li><strong>Terenski podaci:</strong> Snimljene GPS staze, planirane rute, taktički markeri/pinovi, nedavne pretrage te JSON/GPX sigurnosne kopije koje sam izvoziš ili uvoziš.</li>' +
        '<li><strong>Offline paketi mapa:</strong> Vektorske pločice (MVT), visinski DEM podaci (Digital Elevation Model), glifovi fontova i keširani resursi aplikacije za pouzdan rad bez signala u planini i na cesti.</li>' +
      '</ul>' +
      '<p><strong>Izričita garancija bez praćenja:</strong> ViaPeak sadrži <strong>0 reklama</strong>, <strong>0 reklamnih SDK-ova</strong>, <strong>0 kolačića za praćenje trećih strana ili bihevioralne analitike</strong> i <strong>nikad ne prodaje niti iznajmljuje lične podatke</strong>.</p>',

    location:
      '<h2>3. Precizna lokacija, senzori uređaja i Hitno SOS</h2>' +
      '<ul>' +
        '<li><strong>Precizna GPS lokacija:</strong> Kada odobriš pristup lokaciji, ViaPeak čita koordinate, brzinu, smjer, nadmorsku visinu i tačnost lokalno na uređaju isključivo za prikaz pozicije na karti, Turn-by-Turn navigaciju, upozorenja o skretanju sa rute, proračun Zone povratka, snimanje GPS staza i pripremu SOS poruke. ViaPeak ne vrši pozadinsko praćenje niti šalje tvoje GPS logove na naše servere.</li>' +
        '<li><strong>Kompas i senzori orijentacije:</strong> Podaci magnetometra, akcelerometra i orijentacije uređaja obrađuju se isključivo u radnoj memoriji uređaja za kompas, poravnanje karte po smjeru, nebesku kalibraciju i 2.5D panoramski Horizont vrhova.</li>' +
        '<li><strong>Hitno SOS:</strong> Pokretanjem Hitnog SOS-a koordinate, visina i vrijeme formatiraju se lokalno i prosljeđuju nativnoj <code>sms:</code> ili <code>tel:</code> aplikaciji, sistemskom dijeljenju ili međuspremniku. SOS poruke šalje direktno tvoj uređaj/operater bez prolaska kroz ViaPeak servere.</li>' +
      '</ul>',

    'third-party':
      '<h2>4. Online infrastruktura i obrađivači trećih strana</h2>' +
      '<p>Kada je uređaj offline, ViaPeak ne šalje nijedan mrežni zahtjev. Kada si online i aktivno učitavaš karte, tražiš mjesta, računaš rute, provjeravaš prognozu ili preuzimaš offline regije, uređaj komunicira sa sljedećim nezavisnim servisima šaljući samo tehničke parametre zahtjeva (koordinate, indekse pločica, tekst pretrage, <code>accept-language</code>, IP adresu i user-agent — nikad tvoj profil ili SOS kontakt):</p>' +
      '<ul>' +
        '<li><strong>Cloudflare:</strong> Web hosting, globalni CDN, DNS, sigurnosna zaštita i (kada opcioni Cloud Sync bude uključen) Cloudflare D1/R2 pohrana.</li>' +
        '<li><strong>Izvori mapa i visina (OpenFreeMap / OpenStreetMap, AWS Terrarium SRTM DEM i satelitske pločice):</strong> Isporučuju vektorske pločice, DEM visine, fontove i opcioni satelitski sloj.</li>' +
        '<li><strong>Servisi za rutiranje (Valhalla, OSRM i BRouter):</strong> Računaju planinarske, pješačke i automobilske rute te upute skretanja između početne i odredišne tačke.</li>' +
        '<li><strong>Geokodiranje i nazivi naselja (Nominatim i Photon):</strong> Obrađuju pretragu mjesta i obrnuto geokodiranje banera ulaska u naselja u Auto navigaciji.</li>' +
        '<li><strong>Vrijeme i vrhovi (Open-Meteo ICON/ECMWF/ALADIN i Wikidata / OSM):</strong> Pružaju višestruke meteorološke modele i podatke o vrhovima za 2.5D Horizont.</li>' +
      '</ul>',

    account:
      '<h2>5. Opcioni nalog i Cloud Sync (Google OAuth, Email OTP i Offline JWT)</h2>' +
      '<p>Osnovna offline navigacija radi u potpunosti bez naloga. Ako u budućnosti odlučiš otvoriti opcioni ViaPeak nalog i uključiti Cloud Sync, obrađuju se sljedeći podaci:</p>' +
      '<ul>' +
        '<li><strong>Podaci za prijavu:</strong> Tvoja email adresa i identifikator prijave putem <strong>Google OAuth-a</strong> ili jednokratnog 6-cifrenog verifikacijskog koda (Email OTP isporučen putem servisa <strong>Resend</strong>).</li>' +
        '<li><strong>Potpisani 30-dnevni offline JWT token:</strong> Kriptografski potpisan token sesije/plana koji se čuva lokalno na uređaju kako bi pristup radio pouzdano bez mobilnog signala u planini.</li>' +
        '<li><strong>Sinhronizovani podaci:</strong> Markeri/pinovi, postavke aplikacije i GPX/GeoJSON staze koje odabereš sinhronizovati između uređaja, pohranjeni u Cloudflare D1 i R2.</li>' +
      '</ul>' +
      '<p><strong>Google API Services User Data Policy (Limited Use):</strong> Korištenje i prenos informacija primljenih putem Google API-ja strogo poštuje pravilo <em>Limited Use</em>. Google OAuth traži isključivo osnovni identitet i email adresu radi prijave u ViaPeak — aplikacija nikad ne pristupa Gmailu, Google Driveu, Kontaktima niti drugim Google Workspace podacima, i nikad ih ne koristi za oglase ili obuku AI modela.</p>',

    payments:
      '<h2>6. Plaćanja, pretplate i procesori naplate</h2>' +
      '<p>Plaćene ViaPeak PRO pretplate (kada budu aktivirane) obrađuju isključivo ovlašteni platformski procesori:</p>' +
      '<ul>' +
        '<li><strong>Web pretplate:</strong> Obrađuje <strong>Polar</strong> kao <strong>Merchant of Record</strong> (naplata, obračun PDV-a/poreza, fakture i sigurnost plaćanja).</li>' +
        '<li><strong>Mobilne pretplate:</strong> Obrađuju nativno <strong>Google Play Billing</strong> (Android) i <strong>Apple App Store In-App Purchase</strong> (iOS).</li>' +
      '</ul>' +
      '<p>ViaPeak <strong>nikad ne prikuplja, ne vidi niti pohranjuje brojeve platnih kartica ili bankovne podatke</strong>. Primamo samo tehnički status pretplate (nivo plana, aktivno/isteklo, datum isteka i kanal naplate).</p>',

    'legal-basis':
      '<h2>7. Pravni osnovi obrade podataka (GDPR čl. 6)</h2>' +
      '<ul>' +
        '<li><strong>Izvršenje usluge/ugovora (čl. 6(1)(b)):</strong> Pružanje osnovne navigacije, opcionog Cloud Synca i aktivnih PRO funkcionalnosti koje zatražiš.</li>' +
        '<li><strong>Privola (čl. 6(1)(a)):</strong> Pristup preciznoj GPS lokaciji, kompasu/senzorima orijentacije i otvaranje opcionog naloga. Dozvole možeš povući u postavkama uređaja/preglednika u svakom trenutku.</li>' +
        '<li><strong>Legitimni interes (čl. 6(1)(f)):</strong> Održavanje sigurnosti infrastrukture i zaštita API servisa od automatizovane zloupotrebe.</li>' +
      '</ul>',

    deletion:
      '<h2>8. Rok čuvanja i brisanje naloga / podataka</h2>' +
      '<p><strong>Lokalni podaci na uređaju:</strong> Čuvaju se isključivo na tvom uređaju dok ih sam ne obrišeš. Profil i postavke možeš resetovati u <strong>Akaunt → Privatnost</strong>, a sve lokalne staze, markere i offline mape ukloniti kroz postavke memorije preglednika/uređaja ili deinstalacijom aplikacije.</p>' +
      '<p><strong>Nalog i Cloud Sync podaci:</strong> Čuvaju se samo dok je opcioni nalog aktivan. U skladu sa pravilima Google Play Data Safety i Apple App Store 5.1.1(v), <strong>trajno brisanje naloga i svih sinhronizovanih podataka</strong> (email, identifikatori prijave, sinhronizovani markeri, postavke i GPX/GeoJSON staze) bit će dostupno direktno u aplikaciji čim nalozi budu aktivni, a u svakom trenutku možeš zatražiti brisanje slanjem emaila na <a href="mailto:support@viapeak.app?subject=Account%20Deletion%20Request">support@viapeak.app</a> sa naslovom <strong>„Account Deletion Request“</strong> sa registrovane email adrese.</p>' +
      '<p>Potvrđeni zahtjevi za brisanje izvršavaju se trajno u roku do <strong>30 dana</strong>. Zakonske poreske fakture i evidencije plaćanja zasebno čuva ovlašteni procesor plaćanja (Polar, Google Play ili Apple) u skladu sa poreskim propisima, a aktivnu pretplatu potrebno je prethodno otkazati u nadležnom portalu naplate.</p>',

    rights:
      '<h2>9. Tvoja prava zaštite privatnosti (GDPR / EEA / UK / BiH / CCPA-CPRA)</h2>' +
      '<p>U skladu sa važećim propisima (EU/EEA, Ujedinjeno Kraljevstvo, Bosna i Hercegovina, Kalifornija), imaš pravo na <strong>pristup</strong> ličnim podacima, <strong>ispravku</strong> netačnih podataka, <strong>brisanje</strong> („pravo na zaborav“), <strong>ograničenje obrade</strong>, <strong>prenosivost podataka</strong> (uključujući direktni GPX i JSON izvoz u aplikaciji), <strong>prigovor</strong> na obradu te <strong>povlačenje privole</strong> u svakom trenutku, kao i pravo na pritužbu nadležnom tijelu za zaštitu ličnih podataka.</p>' +
      '<p><strong>CCPA / CPRA potvrda:</strong> ViaPeak <strong>ne prodaje</strong> lične podatke, <strong>ne dijeli</strong> ih za ciljani marketing i ne diskriminiše korisnike koji ostvaruju svoja prava. Zahtjeve šalji na <a href="mailto:support@viapeak.app">support@viapeak.app</a>.</p>',

    security:
      '<h2>10. Međunarodni prenos podataka i sigurnost</h2>' +
      '<p>Sva mrežna komunikacija između ViaPeaka i online servisa zaštićena je <strong>TLS/HTTPS enkripcijom u prenosu</strong>. Zbog globalne Cloudflare edge mreže i otvorenih kartografskih/vremenskih servisa, tehnički zahtjevi ili opcioni Cloud Sync podaci mogu se obrađivati izvan zemlje prebivališta uz odgovarajuće mjere zaštite (uključujući EU Standard Contractual Clauses — SCC). Primjenjujemo strogu minimizaciju podataka kako bi osjetljiva historija kretanja ostala na tvom uređaju.</p>',

    children:
      '<h2>11. Privatnost djece (COPPA i GDPR čl. 8)</h2>' +
      '<p>ViaPeak nije namijenjen djeci mlađoj od <strong>13 godina</strong> (odnosno mlađoj od <strong>16 godina</strong> u državama EEA/UK gdje zakon propisuje višu dobnu granicu) i svjesno ne prikuplja njihove lične podatke. Ako roditelj ili staratelj smatra da je dijete dostavilo lične podatke ViaPeaku, može zatražiti hitno brisanje putem <a href="mailto:support@viapeak.app">support@viapeak.app</a>.</p>',

    contact:
      '<h2>12. Izmjene politike i kontakt</h2>' +
      '<p>Ovu Politiku privatnosti možemo povremeno ažurirati radi uvođenja novih funkcionalnosti (poput Cloud Synca ili mobilnih verzija) ili zakonskih promjena. Kod značajnih izmjena ažurirat ćemo datum stupanja na snagu iznad i prikazati obavijest u aplikaciji.</p>' +
      '<p>Pitanja i zahtjevi: <a href="mailto:support@viapeak.app">support@viapeak.app</a> · Web: <a href="https://viapeak.app">https://viapeak.app</a></p>'
  }
});
