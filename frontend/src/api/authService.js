import { request, saveToken, clearToken, getToken } from './client';

export const ROLES = { ADMIN: 'admin', MEMBER: 'member' };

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
