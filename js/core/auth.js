// ViaPeak — Offline-First Client Auth State & API Layer (Google OAuth + Email OTP)
// Never blocks the map or shows red errors when offline or when /api/* is unavailable.

export const GOOGLE_START_URL = '/api/auth/google/start';

const _listeners = new Set();
const _noticeListeners = new Set();
let _initialized = false;
let _pendingNotice = null;

let _state = {
  status: 'idle',
  authenticated: false,
  user: null,
  online: typeof navigator === 'undefined' ? true : navigator.onLine !== false
};

export function isSafeAvatarUrl(raw) {
  if (typeof raw !== 'string' || !raw || raw.length > 512) return false;
  try {
    return new URL(raw).protocol === 'https:';
  } catch {
    return false;
  }
}

export function getAuthState() {
  return {
    status: _state.status,
    authenticated: _state.authenticated,
    user: _state.user ? { ..._state.user } : null,
    online: _state.online
  };
}

function emitState() {
  const snap = getAuthState();
  for (const fn of _listeners) {
    try { fn(snap); } catch {}
  }
}

function setState(patch) {
  _state = { ..._state, ...patch };
  emitState();
}

export function onAuthChange(cb) {
  if (typeof cb !== 'function') return () => {};
  _listeners.add(cb);
  return () => { _listeners.delete(cb); };
}

export function onAuthNotice(cb) {
  if (typeof cb !== 'function') return () => {};
  _noticeListeners.add(cb);
  if (_pendingNotice) {
    const kind = _pendingNotice;
    _pendingNotice = null;
    try { cb(kind); } catch {}
  }
  return () => { _noticeListeners.delete(cb); };
}

function emitNotice(kind) {
  if (_noticeListeners.size === 0) {
    _pendingNotice = kind;
    return;
  }
  for (const fn of _noticeListeners) {
    try { fn(kind); } catch {}
  }
}

export function consumeAuthRedirectParam() {
  if (typeof window === 'undefined' || !window.location) return null;
  try {
    const url = new URL(window.location.href);
    const val = url.searchParams.get('auth');
    if (val !== 'ok' && val !== 'cancelled') return null;
    url.searchParams.delete('auth');
    const clean = url.pathname + (url.search ? url.search : '') + (url.hash || '');
    if (window.history && typeof window.history.replaceState === 'function') {
      window.history.replaceState(null, '', clean);
    }
    return val;
  } catch {
    return null;
  }
}

function sanitizeUser(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || typeof raw.email !== 'string') {
    return null;
  }
  return {
    id: raw.id,
    email: raw.email,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : null,
    avatar_url: isSafeAvatarUrl(raw.avatar_url) ? raw.avatar_url : null
  };
}

export async function refreshAuthMe() {
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  if (!isOnline) {
    setState({ online: false, status: _state.authenticated ? 'signed_in' : 'offline' });
    return getAuthState();
  }
  try {
    const res = await fetch('/api/auth/me', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    });
    if (!res.ok) {
      setState({ online: true, authenticated: false, user: null, status: 'guest' });
      return getAuthState();
    }
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      setState({ online: true, authenticated: false, user: null, status: 'guest' });
      return getAuthState();
    }
    const data = await res.json();
    const user = data && data.authenticated ? sanitizeUser(data.user) : null;
    setState({
      online: true,
      authenticated: Boolean(user),
      user,
      status: user ? 'signed_in' : 'guest'
    });
  } catch {
    setState({
      online: typeof navigator === 'undefined' ? false : navigator.onLine !== false,
      status: _state.authenticated ? 'signed_in' : 'offline'
    });
  }
  return getAuthState();
}

export function initAuth() {
  if (_initialized) return;
  _initialized = true;

  const redirectKind = consumeAuthRedirectParam();
  if (redirectKind) emitNotice(redirectKind);

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => {
      setState({ online: true });
      refreshAuthMe();
    });
    window.addEventListener('offline', () => {
      setState({ online: false, status: _state.authenticated ? 'signed_in' : 'offline' });
    });
  }

  refreshAuthMe();
}

async function postAuthJson(path, body) {
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  if (!isOnline) {
    setState({ online: false });
    return { ok: false, error: 'offline' };
  }
  try {
    const res = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: body ? JSON.stringify(body) : '{}'
    });
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await res.json() : null;
    if (!res.ok) {
      return {
        ok: false,
        error: data && typeof data.error === 'string' ? data.error : 'request_failed',
        retryAfter: data && typeof data.retryAfter === 'number' ? data.retryAfter : undefined,
        attemptsLeft: data && typeof data.attemptsLeft === 'number' ? data.attemptsLeft : undefined
      };
    }
    return data && typeof data === 'object' ? { ok: true, ...data } : { ok: true };
  } catch {
    return { ok: false, error: 'offline' };
  }
}

export async function requestOtpCode(email) {
  return postAuthJson('/api/auth/otp/request', { email: String(email || '').trim() });
}

export async function verifyOtpCode(email, code) {
  const res = await postAuthJson('/api/auth/otp/verify', {
    email: String(email || '').trim(),
    code: String(code || '').trim()
  });
  if (res.ok && res.user) {
    const user = sanitizeUser(res.user);
    if (user) {
      setState({ online: true, authenticated: true, user, status: 'signed_in' });
    }
  }
  return res;
}

export async function logoutAuth() {
  const res = await postAuthJson('/api/auth/logout', null);
  setState({ authenticated: false, user: null, status: _state.online ? 'guest' : 'offline' });
  return res;
}
