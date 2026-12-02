// Client for the backend auth API (backend/src/app/api/auth, backend/src/app/api/me).
//
// User shape from the API: { id, username, role }. Errors come back as
// { error: "..." }; a 401 means the token is missing, expired or revoked.

export const API_URL = (process.env.REACT_APP_API_URL || 'http://localhost:4000').replace(/\/$/, '');

const TOKEN_KEY = 'momentum.token';

export const ROLES = { ADMIN: 'admin', MEMBER: 'member' };

export class ApiError extends Error {
  constructor(message, status, field) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.field = field; // form field the error belongs to, if we can tell
  }
}

// --- token storage: localStorage for "keep me signed in", else this tab only ---

function storages() {
  try {
    return [localStorage, sessionStorage];
  } catch {
    return [];
  }
}

export function getToken() {
  for (const s of storages()) {
    try {
      const token = s.getItem(TOKEN_KEY);
      if (token) return token;
    } catch {
      // storage blocked; act signed out
    }
  }
  return null;
}

function saveToken(token, remember) {
  clearToken();
  try {
    (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
  } catch {
    // storage blocked; the session lasts until the page reloads
  }
}

function clearToken() {
  for (const s of storages()) {
    try {
      s.removeItem(TOKEN_KEY);
    } catch {
      // ignore
    }
  }
}

// --- requests ---

// Which form field a backend message is about, so the UI can show it inline.
function fieldFor(message) {
  if (/username/i.test(message)) return 'username';
  if (/password/i.test(message)) return 'password';
  return undefined;
}

export async function request(path, { method = 'GET', body, auth = true } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = auth ? getToken() : null;
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Can't reach the server. Check that the backend is running.", 0);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = data.error || `Request failed (${res.status})`;
    throw new ApiError(message, res.status, res.status === 401 ? undefined : fieldFor(message));
  }
  return data;
}

// --- auth ---

export async function login({ username, password, remember = false }) {
  const { token, user } = await request('/api/auth/login', {
    method: 'POST',
    body: { username: username.trim(), password },
    auth: false,
  });
  saveToken(token, remember);
  return user;
}

// The API creates the account without signing in, so log in straight after.
export async function register({ username, password }) {
  await request('/api/auth/register', {
    method: 'POST',
    body: { username: username.trim(), password },
    auth: false,
  });
  return login({ username, password, remember: true });
}

export async function logout() {
  try {
    if (getToken()) await request('/api/auth/logout', { method: 'POST' });
  } catch {
    // already expired or server down: signing out locally is what matters
  } finally {
    clearToken();
  }
}

// Restores the session from a saved token; null if there isn't a valid one.
export async function getCurrentUser() {
  if (!getToken()) return null;
  try {
    const { user } = await request('/api/me');
    return user;
  } catch (err) {
    if (err.status === 401) clearToken();
    else throw err;
    return null;
  }
}
