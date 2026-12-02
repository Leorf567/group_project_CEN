import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes, ROUTER_FUTURE } from './App';
import { AuthProvider } from './context/AuthContext';
import { passwordStrength, validateRegister } from './utils/validation';

// In-memory stand-in for the backend auth routes, matching their JSON shapes.
function fakeApi() {
  const users = [
    { id: 1, username: 'admin_reda', password: 'zebitans123', role: 'admin' },
    { id: 2, username: 'nick', password: 'zebitans123', role: 'member' },
  ];
  const tokens = new Map();
  const json = (status, body) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });
  const pub = ({ id, username, role }) => ({ id, username, role });
  // same shape as GET /api/admin/analytics (docs/admin-analytics-api.md)
  const analytics = {
    users: { total: 3, admins: 1, members: 2, newLast7Days: 1 },
    missions: { total: 2, shared: 1 },
    tasks: { total: 5, counts: { TODO: 2, IN_PROGRESS: 1, DONE: 2 } },
    social: { friendships: 1, pendingRequests: 0, posts: 4, milestones: 1, postsLast7Days: 2 },
    completions: [{ day: new Date().toISOString().slice(0, 10), completed: 2 }],
  };

  const handler = jest.fn((url, { method = 'GET', headers = {}, body } = {}) => {
    const path = new URL(url).pathname;
    const data = body ? JSON.parse(body) : {};
    const token = headers.Authorization?.replace('Bearer ', '');

    if (path === '/api/auth/login' && method === 'POST') {
      const user = users.find((u) => u.username.toLowerCase() === data.username.toLowerCase());
      if (!user || user.password !== data.password) return json(401, { error: 'Invalid username or password' });
      const t = `tok-${user.id}-${tokens.size}`;
      tokens.set(t, user);
      return json(200, { token: t, expiresAt: new Date().toISOString(), user: pub(user) });
    }
    if (path === '/api/auth/register' && method === 'POST') {
      if (users.some((u) => u.username.toLowerCase() === data.username.toLowerCase()))
        return json(409, { error: 'Username already taken' });
      const user = { id: users.length + 1, ...data, role: 'member' };
      users.push(user);
      return json(201, { user: pub(user) });
    }
    if (!tokens.has(token)) return json(401, { error: 'You need to log in' });
    if (path === '/api/me') return json(200, { user: pub(tokens.get(token)) });
    if (path === '/api/auth/logout') {
      tokens.delete(token);
      return json(200, { ok: true });
    }
    if (path === '/api/admin/analytics') {
      if (tokens.get(token).role !== 'admin') return json(403, { error: 'Admins only' });
      return json(200, analytics);
    }
    return json(404, { error: 'Not found' });
  });
  return { handler, users };
}

let api;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  api = fakeApi();
  global.fetch = api.handler;
});

function renderAt(path) {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]} future={ROUTER_FUTURE}>
        <AppRoutes />
      </MemoryRouter>
    </AuthProvider>
  );
}

async function signIn(username, password, path = '/login') {
  const view = renderAt(path);
  userEvent.type(await screen.findByLabelText(/^username$/i), username);
  userEvent.type(screen.getByLabelText(/^password$/i), password);
  userEvent.click(screen.getByRole('button', { name: /sign in/i }));
  return view;
}

async function fillRegister(username, password) {
  renderAt('/register');
  userEvent.type(await screen.findByLabelText(/^username$/i), username);
  userEvent.type(screen.getByLabelText(/^password$/i), password);
  userEvent.type(screen.getByLabelText(/confirm password/i), password);
  userEvent.click(screen.getByRole('button', { name: /create account/i }));
}

test('signed-out visitors are sent to the login page', async () => {
  renderAt('/dashboard');
  expect(await screen.findByRole('heading', { name: /welcome back/i })).toBeInTheDocument();
});

test('login shows field errors when submitted empty, without calling the API', async () => {
  renderAt('/login');
  userEvent.click(await screen.findByRole('button', { name: /sign in/i }));
  expect(screen.getByText(/enter your username/i)).toBeInTheDocument();
  expect(screen.getByText(/enter your password/i)).toBeInTheDocument();
  expect(api.handler).not.toHaveBeenCalled();
});

test('login shows the server error for a wrong password', async () => {
  await signIn('nick', 'wrong-password');
  expect(await screen.findByText(/invalid username or password/i)).toBeInTheDocument();
});

test('members sign in, the token is saved, and there is no admin link', async () => {
  await signIn('nick', 'zebitans123');
  expect(await screen.findByText(/good to see you, nick/i)).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /^admin$/i })).not.toBeInTheDocument();
  expect(localStorage.getItem('momentum.token')).toMatch(/^tok-2-/);
});

test('admins see the admin link and the app-wide analytics', async () => {
  await signIn('admin_reda', 'zebitans123');
  userEvent.click(await screen.findByRole('link', { name: /^admin$/i }));
  expect(await screen.findByRole('heading', { name: /admin tools/i })).toBeInTheDocument();

  const totals = await screen.findByRole('region', { name: 'App totals' });
  expect(within(totals).getByText('Users').nextSibling).toHaveTextContent('3');
  expect(within(totals).getByText('Tasks').nextSibling).toHaveTextContent('5');
  expect(within(totals).getByText('1 admin, 2 members')).toBeInTheDocument();
  const byStatus = screen.getByRole('region', { name: 'Tasks by status' });
  expect(within(byStatus).getByText('Done').nextSibling).toHaveTextContent('2');
});

test('members are kept out of the admin page', async () => {
  await signIn('nick', 'zebitans123', '/admin');
  expect(await screen.findByText(/good to see you, nick/i)).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: /admin tools/i })).not.toBeInTheDocument();
  expect(api.handler.mock.calls.some(([url]) => url.endsWith('/api/admin/analytics'))).toBe(false);
});

test('a saved token restores the session through /api/me', async () => {
  const first = await signIn('nick', 'zebitans123');
  await screen.findByText(/good to see you, nick/i);
  const token = localStorage.getItem('momentum.token');
  first.unmount();

  renderAt('/profile');
  expect(await screen.findByRole('heading', { name: '@nick' })).toBeInTheDocument();
  const meCall = api.handler.mock.calls.find(([url]) => url.endsWith('/api/me'));
  expect(meCall[1].headers.Authorization).toBe(`Bearer ${token}`);
});

test('an expired token sends the user back to login and is cleared', async () => {
  localStorage.setItem('momentum.token', 'expired');
  renderAt('/dashboard');
  expect(await screen.findByRole('heading', { name: /welcome back/i })).toBeInTheDocument();
  expect(localStorage.getItem('momentum.token')).toBeNull();
});

test('after signing in, users return to the page they originally asked for', async () => {
  await signIn('nick', 'zebitans123', '/profile');
  expect(await screen.findByRole('heading', { name: /^account$/i })).toBeInTheDocument();
});

test('a new user can register, gets signed in and lands on the dashboard', async () => {
  await fillRegister('jordan_lee', 'Sup3rSecret!');
  expect(await screen.findByText(/welcome aboard, jordan_lee/i)).toBeInTheDocument();
  expect(api.users.map((u) => u.username)).toContain('jordan_lee');
});

test('registering a taken username shows the server error on that field', async () => {
  await fillRegister('Nick', 'Sup3rSecret!');
  expect(await screen.findByText('Username already taken')).toBeInTheDocument();
  expect(screen.getByLabelText(/^username$/i)).toHaveAttribute('aria-invalid', 'true');
});

test('logging out revokes the token on the server', async () => {
  await signIn('nick', 'zebitans123');
  userEvent.click(await screen.findByRole('button', { name: /account menu/i }));
  userEvent.click(screen.getByRole('menuitem', { name: /log out/i }));
  expect(await screen.findByRole('heading', { name: /welcome back/i })).toBeInTheDocument();
  expect(api.handler.mock.calls.some(([url]) => url.endsWith('/api/auth/logout'))).toBe(true);
  expect(localStorage.getItem('momentum.token')).toBeNull();
});

test('an unreachable server shows a clear message', async () => {
  global.fetch = jest.fn(() => Promise.reject(new TypeError('Failed to fetch')));
  await signIn('nick', 'zebitans123');
  expect(await screen.findByText(/can't reach the server/i)).toBeInTheDocument();
});

describe('validation', () => {
  test('matches the backend username and password rules', () => {
    expect(validateRegister({ username: 'ab', password: 'x', confirmPassword: 'y' })).toEqual({
      username: expect.any(String),
      password: expect.any(String),
      confirmPassword: expect.any(String),
    });
    expect(validateRegister({ username: 'jordan.lee', password: 'abcdefgh', confirmPassword: 'abcdefgh' }).username)
      .toMatch(/letters, numbers and _/);
    expect(validateRegister({ username: 'jordan_lee', password: 'abcdefgh', confirmPassword: 'abcdefgh' })).toEqual({});
  });

  test('scores password strength', () => {
    expect(passwordStrength('').score).toBe(0);
    expect(passwordStrength('Sup3rSecret!').score).toBe(4);
  });
});
