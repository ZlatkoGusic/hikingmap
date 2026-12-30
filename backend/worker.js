// ViaPeak — Cloudflare Workers Static Assets entrypoint
// Routes /api/* to Worker handlers and serves bundled ./dist assets via env.ASSETS.

import { handleHealth } from './health.js';
import { handleGoogleCallback, handleGoogleStart } from './auth-google.js';
import { handleAuthMe, handleLogout, handleOtpRequest, handleOtpVerify } from './auth-otp.js';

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

    if (pathname === '/api' || pathname.startsWith('/api/')) {
      return jsonNotFound(method);
    }

    if (env && env.ASSETS && typeof env.ASSETS.fetch === 'function') {
      return env.ASSETS.fetch(request);
    }

    return jsonNotFound(method);
  }
};
