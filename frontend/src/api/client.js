const apiBase = (
  process.env.REACT_APP_API_BASE_URL || 'http://localhost:4000/api'
).replace(/\/$/, '');

const tokenKey = 'momentum.apiToken';

// "remember me" keeps the login after the browser closes
export function saveToken(token, remember = false) {
  clearToken();
  const storage = remember ? localStorage : sessionStorage;
  storage.setItem(tokenKey, token);
}

export function getToken() {
  return sessionStorage.getItem(tokenKey) || localStorage.getItem(tokenKey);
}

export function clearToken() {
  sessionStorage.removeItem(tokenKey);
  localStorage.removeItem(tokenKey);
}

// paths are relative to /api, for example /auth/login or /missions
export async function apiRequest(path, { method = 'GET', body } = {}) {
  const token = getToken();
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetch(`${apiBase}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });

    // pass the API's error message to the screen that made the request
    if (!response.ok) {
      const details = await response.json().catch(() => ({}));
      const error = new Error(details.error || `Request failed (${response.status})`);
      error.status = response.status;
      throw error;
    }

    if (response.status === 204) return null;

    // the report endpoint returns a CSV file the browser can download
    if (response.headers.get('content-type')?.includes('text/csv')) {
      return await response.blob();
    }

    return await response.json();
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error('The request timed out. Please try again.');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}