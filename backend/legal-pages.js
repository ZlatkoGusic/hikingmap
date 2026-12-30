// ViaPeak — Standalone Responsive Bilingual (BS/EN) Legal Pages Fallback for Cloudflare Worker
// Used if GET /privacy or GET /terms reaches the Worker directly without env.ASSETS.

const HTML_HEADERS = Object.freeze({
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'public, max-age=300',
  'X-Content-Type-Options': 'nosniff'
});

function renderShell(title, lang, bodyHtml, otherHref, otherLabel) {
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} — ViaPeak</title>
<style>
:root{color-scheme:light;--bg:#f6f8f5;--card:#fff;--ink:#16221c;--mut:#4c5d54;--bdr:#dce4de;--acc:#1b4332}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
header{background:var(--card);border-bottom:1px solid var(--bdr);padding:16px 20px}
.in{max-width:780px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.brand{font-weight:800;letter-spacing:.04em;color:var(--acc);text-decoration:none}
.nav{display:flex;gap:12px;font-size:14px}
.nav a{color:var(--acc);font-weight:600;text-decoration:none}
main{max-width:780px;margin:24px auto;padding:0 16px 48px}
article{background:var(--card);border:1px solid var(--bdr);border-radius:14px;padding:24px}
h1{margin:0 0 8px;font-size:26px;line-height:1.25}
h2{margin:22px 0 6px;font-size:17px;color:var(--acc)}
p,li{color:var(--ink);margin:6px 0}
.sub{color:var(--mut);font-size:14px;margin-bottom:18px}
</style>
</head>
<body>
<header><div class="in">
  <a class="brand" href="/">VIAPEAK</a>
  <nav class="nav">
    <a href="/privacy">Privacy / Privatnost</a>
    <a href="/terms">Terms / Uslovi</a>
    <a href="${otherHref}">${otherLabel}</a>
  </nav>
</div></header>
<main><article>${bodyHtml}</article></main>
</body>
</html>`;
}

function privacyBody(isBs) {
  if (isBs) {
    return `<h1>Politika privatnosti</h1>
<p class="sub">ViaPeak (viapeak.app) · Offline-first planinarska i navigacijska aplikacija</p>
<h2>1. Offline-first i opcionalna prijava</h2>
<p>ViaPeak radi potpuno lokalno bez naloga. Karte, GPS, markeri, planirane rute i snimljeni trekovi pohranjuju se lokalno na tvom uređaju. Prijava (Google OAuth ili jednokratni e-mail kod) je potpuno opcionalna i služi za sinhronizaciju podataka između uređaja.</p>
<h2>2. Podaci koje obrađujemo pri prijavi</h2>
<p>Ako se prijaviš, čuvamo samo e-mail adresu, ime/avatar (ako je dostupno putem Google prijave), hash sesije i sinhronizovane markere, rute i trekove koje izričito sačuvaš. Ne prodajemo podatke, ne koristimo oglase ni analitičko praćenje.</p>
<h2>3. Google OAuth Limited Use</h2>
<p>Podaci dobijeni putem Google prijave koriste se isključivo za autentifikaciju i prikaz tvog ViaPeak naloga, u skladu sa Google API Services User Data Policy (Limited Use).</p>
<h2 id="deletion">4. Brisanje podataka i kontakt</h2>
<p>Zahtjev za potpuno brisanje naloga i svih sinhronizovanih podataka možeš poslati na <a href="mailto:support@viapeak.app">support@viapeak.app</a>.</p>`;
  }
  return `<h1>Privacy Policy</h1>
<p class="sub">ViaPeak (viapeak.app) · Offline-first hiking & outdoor navigation app</p>
<h2>1. Offline-First & Optional Sign-In</h2>
<p>ViaPeak works completely locally without an account. Maps, GPS, pins, planned routes, and recorded tracks stay on your device. Sign-in (Google OAuth or one-time email code) is completely optional and used for cross-device cloud sync.</p>
<h2>2. Data Processed When Signed In</h2>
<p>When signed in, we store only your email address, display name/avatar (if provided by Google), hashed session tokens, and the pins, routes, and tracks you choose to sync. We do not sell data, show ads, or run third-party tracking.</p>
<h2>3. Google OAuth Limited Use</h2>
<p>Information received from Google Sign-In is used solely to authenticate and display your ViaPeak account in compliance with the Google API Services User Data Policy (Limited Use).</p>
<h2 id="deletion">4. Data Deletion & Support</h2>
<p>To request deletion of your account and all synced cloud data, contact <a href="mailto:support@viapeak.app">support@viapeak.app</a>.</p>`;
}

function termsBody(isBs) {
  if (isBs) {
    return `<h1>Uslovi korištenja</h1>
<p class="sub">ViaPeak (viapeak.app) · Pravila korištenja i sigurnosna napomena</p>
<h2 id="safety">1. Terenska sigurnost</h2>
<p>ViaPeak je pomoćni navigacijski alat za planinarenje i kretanje u prirodi. Kartografski podaci (uključujući OpenStreetMap) i GPS signal mogu sadržavati greške ili kasniti. Uvijek koristi sopstvenu procjenu, službenu markaciju i papirnu kartu na zahtjevnom terenu.</p>
<h2>2. Nalog i sinhronizacija</h2>
<p>Korištenje naloga je opcionalno. Odgovoran si za pristup svom e-mail ili Google nalogu. Zadržavaš puno vlasništvo nad svojim markerima, rutama i trekovima.</p>
<h2 id="refunds">3. Planovi, podrška i kontakt</h2>
<p>Za sva pitanja u vezi sa korištenjem aplikacije, podacima ili budućim planovima kontaktiraj <a href="mailto:support@viapeak.app">support@viapeak.app</a>.</p>`;
  }
  return `<h1>Terms of Use</h1>
<p class="sub">ViaPeak (viapeak.app) · Terms of service & outdoor safety notice</p>
<h2 id="safety">1. Outdoor Safety</h2>
<p>ViaPeak is an auxiliary outdoor navigation tool. Map data (including OpenStreetMap) and GPS readings may be incomplete or inaccurate. Always rely on your own judgement, trail markings, and backup navigation in backcountry terrain.</p>
<h2>2. Accounts & Cloud Sync</h2>
<p>Accounts are optional. You remain the full owner of your pins, planned routes, and recorded tracks stored locally or synced to ViaPeak cloud storage.</p>
<h2 id="refunds">3. Plans & Support</h2>
<p>For questions about ViaPeak, account data, or future plans, email <a href="mailto:support@viapeak.app">support@viapeak.app</a>.</p>`;
}

export function handleLegalFallback(request, pathname) {
  const method = String(request?.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  const url = new URL(request.url);
  const langParam = (url.searchParams.get('lang') || '').toLowerCase();
  const acceptLang = (request.headers.get('accept-language') || '').toLowerCase();
  const isBs = langParam === 'bs' || (!langParam && /\b(bs|hr|sr)\b/.test(acceptLang));
  const isPrivacy = pathname === '/privacy' || pathname === '/privacy/';
  const basePath = isPrivacy ? '/privacy' : '/terms';
  const otherHref = isBs ? `${basePath}?lang=en` : `${basePath}?lang=bs`;
  const otherLabel = isBs ? 'English' : 'Bosanski';
  const title = isPrivacy ? (isBs ? 'Politika privatnosti' : 'Privacy Policy') : (isBs ? 'Uslovi korištenja' : 'Terms of Use');
  const html = renderShell(title, isBs ? 'bs' : 'en', isPrivacy ? privacyBody(isBs) : termsBody(isBs), otherHref, otherLabel);
  return new Response(method === 'HEAD' ? null : html, { status: 200, headers: HTML_HEADERS });
}
