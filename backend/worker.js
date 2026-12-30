// ViaPeak — Cloudflare Workers Static Assets entrypoint
// Routes /api/* to Worker handlers and serves bundled ./dist assets via env.ASSETS.

import { handleHealth } from './health.js';
import { handleGoogleCallback, handleGoogleStart } from './auth-google.js';
import { handleAuthMe, handleLogout, handleOtpRequest, handleOtpVerify } from './auth-otp.js';
import { handleSyncBlob, handleSyncPush, handleSyncState } from './sync-routes.js';
import { handleLegalFallback } from './legal-pages.js';

const JSON_SECURITY_HEADERS = Object.freeze({
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff'
});

function jsonNotFound(method) {
  return new Response(
    method === 'HEAD' ? null : JSON.stringify({ ok: false, error: 'not_found' }),
    { status: 404, headers: JSON_SECURITY_HEADERS }
  );
}

const AUTH_ROUTES = Object.freeze({
  '/api/auth/me': handleAuthMe,
  '/api/auth/google/start': handleGoogleStart,
  '/api/auth/google/callback': handleGoogleCallback,
  '/api/auth/otp/request': handleOtpRequest,
  '/api/auth/otp/verify': handleOtpVerify,
  '/api/auth/logout': handleLogout
});

const LEGAL_PATHS = Object.freeze(new Set(['/privacy', '/privacy/', '/terms', '/terms/']));

function parseBlobPath(pathname) {
  if (!pathname.startsWith('/api/sync/blob/')) return null;
  const parts = pathname.slice('/api/sync/blob/'.length).split('/');
  if (parts.length !== 2) return { type: '', id: '' };
  try {
    return { type: decodeURIComponent(parts[0]), id: decodeURIComponent(parts[1]) };
  } catch {
    return { type: '', id: '' };
  }
}

export default {
  async fetch(request, env, _ctx) {
    const method = String(request && request.method ? request.method : 'GET').toUpperCase();
    let pathname = '';
    try {
      pathname = new URL(request.url).pathname;
    } catch {
      return jsonNotFound(method);
    }

    if (pathname === '/api/health') {
      return handleHealth(request, env);
    }

    const authHandler = AUTH_ROUTES[pathname];
    if (authHandler) {
      return authHandler(request, env);
    }

    if (pathname === '/api/sync/state') {
      return handleSyncState(request, env);
    }
    if (pathname === '/api/sync/push') {
      return handleSyncPush(request, env);
    }
    const blobRef = parseBlobPath(pathname);
    if (blobRef) {
      return handleSyncBlob(request, env, blobRef.type, blobRef.id);
    }

    if (pathname === '/api' || pathname.startsWith('/api/')) {
      return jsonNotFound(method);
    }

    if (LEGAL_PATHS.has(pathname)) {
      if (env && env.ASSETS && typeof env.ASSETS.fetch === 'function') {
        const assetRes = await env.ASSETS.fetch(request);
        if (assetRes && assetRes.status === 200) return assetRes;
      }
      return handleLegalFallback(request, pathname);
    }

    if (env && env.ASSETS && typeof env.ASSETS.fetch === 'function') {
      return env.ASSETS.fetch(request);
    }

    return jsonNotFound(method);
  }
};
