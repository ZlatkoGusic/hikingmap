// ViaPeak — Cloudflare Pages Function: GET /api/health
// Reports binding availability and lightweight DB readiness without leaking internal metadata.

export async function onRequestGet({ env } = {}) {
  const hasDb = Boolean(env && env.DB && typeof env.DB.prepare === 'function');
  const hasR2 = Boolean(env && env.TRACKS_BUCKET);
  let dbReady = false;

  if (hasDb) {
    try {
      const row = await env.DB.prepare('SELECT 1 AS ok').first();
      dbReady = Boolean(row && Number(row.ok) === 1);
    } catch {
      dbReady = false;
    }
  }

  const payload = {
    ok: true,
    service: 'viapeak-api',
    bindings: {
      db: hasDb,
      r2: hasR2
    },
    dbReady
  };

  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}
