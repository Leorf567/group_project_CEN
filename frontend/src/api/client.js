const host = (process.env.REACT_APP_API_URL || 'http://localhost:4000').replace(/\/$/, '');
const apiBase = (process.env.REACT_APP_API_BASE_URL || host + '/api').replace(/\/$/, '');

const TOKEN_KEY = 'momentum.token';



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
      const token = s.getItem(TOKEN_KEY) || s.getItem('momentum.apiToken');
      if (token) return token;
    } catch {
      // storage blocked; act signed out
    }
  }
  return null;
}

export function saveToken(token, remember) {
  clearToken();
  try {
    (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
  } catch {
    // storage blocked; the session lasts until the page reloads
  }
}

export function clearToken() {
  for (const s of storages()) {
    try {
      s.removeItem(TOKEN_KEY);
      s.removeItem('momentum.apiToken');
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

export async function request(path, { method = 'GET', body, auth = true, download = false } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = auth ? getToken() : null;
  if (token) headers.Authorization = `Bearer ${token}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(apiBase + path.slice('/api'.length), {
      method, headers, signal: controller.signal, body: JSON.stringify(body),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      const message = data.error || `Request failed (${res.status})`;
      throw new ApiError(message, res.status, res.status === 401 ? undefined : fieldFor(message));
    }
    if (download) {
      return { blob: await res.blob(), disposition: res.headers.get('Content-Disposition') || '' };
    }
    return res.status === 204 ? null : await res.json();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (controller.signal.aborted) throw new ApiError('The request timed out. Please try again.', 0);
    throw new ApiError("Can't reach the server. Check that the backend is running.", 0);
  } finally {
    clearTimeout(timer);
  }
}
