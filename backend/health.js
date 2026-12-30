// ViaPeak — Cloudflare Worker API: GET/HEAD /api/health
// Verifies D1 (`SELECT 1` + `users` table) and R2 binding availability without leaking internals.

const HEALTH_HEADERS = Object.freeze({
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff'
});

export async function handleHealth(request, env = {}) {
  const method = String(request && request.method ? request.method : 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    return new Response(JSON.stringify({ ok: false, error: 'method_not_allowed' }), {
      status: 405,
      headers: { ...HEALTH_HEADERS, Allow: 'GET, HEAD' }
    });
  }

  const hasDb = Boolean(env && env.DB && typeof env.DB.prepare === 'function');
  const hasR2 = Boolean(
    env &&
    env.TRACKS_BUCKET &&
    typeof env.TRACKS_BUCKET.get === 'function' &&
    typeof env.TRACKS_BUCKET.put === 'function'
  );

  let dbReady = false;
  if (hasDb) {
    try {
      const ping = await env.DB.prepare('SELECT 1 AS ok').first();
      if (ping && Number(ping.ok) === 1) {
        const tbl = await env.DB
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'users'")
          .first();
        dbReady = Boolean(tbl && tbl.name === 'users');
      }
    } catch {
      dbReady = false;
    }
  }

  const ok = Boolean(hasDb && hasR2 && dbReady);
  const payload = {
    ok,
    service: 'viapeak-api',
    bindings: {
      db: hasDb,
      r2: hasR2
    },
    dbReady
  };

  return new Response(method === 'HEAD' ? null : JSON.stringify(payload), {
    status: ok ? 200 : 503,
    headers: HEALTH_HEADERS
  });
}
