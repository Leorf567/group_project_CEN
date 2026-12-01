import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes, ROUTER_FUTURE } from './App';
import { AuthProvider } from './context/AuthContext';
import { passwordStrength, validateRegister } from './utils/validation';
import { apiRequest } from './api/client';

// give each test control over the API response while keeping real token storage
jest.mock('./api/client', () => ({
  ...jest.requireActual('./api/client'),
  apiRequest: jest.fn(),
}));

function loginResponse(username, role = 'member') {
  return { token: 'test-token', user: { id: 1, username, role } };
}

function renderAt(path) {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]} future={ROUTER_FUTURE}>
        <AppRoutes />
      </MemoryRouter>
    </AuthProvider>
  );
}

async function signIn(identifier, password) {
  renderAt('/login');
  userEvent.type(await screen.findByLabelText(/email or username/i), identifier);
  userEvent.type(screen.getByLabelText(/^password$/i), password);
  userEvent.click(screen.getByRole('button', { name: /sign in/i }));
}

beforeEach(() => {
  apiRequest.mockReset();
  localStorage.clear();
  sessionStorage.clear();
});

test('signed-out visitors are sent to the login page', async () => {
  renderAt('/dashboard');
  expect(await screen.findByRole('heading', { name: /welcome back/i })).toBeInTheDocument();
});

test('login shows field errors when submitted empty', async () => {
  renderAt('/login');
  userEvent.click(await screen.findByRole('button', { name: /sign in/i }));
  expect(screen.getByText(/enter your email or username/i)).toBeInTheDocument();
  expect(screen.getByText(/enter your password/i)).toBeInTheDocument();
});

test('login rejects a wrong password', async () => {
  apiRequest.mockRejectedValueOnce(new Error('Invalid username or password'));
  await signIn('member', 'nope');
  expect(await screen.findByText(/invalid username or password/i)).toBeInTheDocument();
});

test('members can sign in and do not see the admin link', async () => {
  apiRequest.mockResolvedValueOnce(loginResponse('member'));
  await signIn('member', 'Member123!');
  expect(await screen.findByText(/good to see you, member/i, {}, { timeout: 2000 })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /^admin$/i })).not.toBeInTheDocument();
});

test('admins see the admin link and the user list', async () => {
  apiRequest.mockResolvedValueOnce(loginResponse('admin', 'admin'));
  await signIn('admin', 'Admin123!');
  userEvent.click(await screen.findByRole('link', { name: /^admin$/i }, { timeout: 2000 }));
  expect(await screen.findByText('admin@momentum.dev', {}, { timeout: 2000 })).toBeInTheDocument();
  expect(screen.getByText('member@momentum.dev')).toBeInTheDocument();
});

test('a new user can register and lands on the dashboard', async () => {
  // registration creates the account, then login returns the session token
  apiRequest.mockResolvedValueOnce({ user: { id: 1, username: 'jordan', role: 'member' } });
  apiRequest.mockResolvedValueOnce(loginResponse('jordan'));

  renderAt('/register');
  userEvent.type(await screen.findByLabelText(/full name/i), 'Jordan Lee');
  userEvent.type(screen.getByLabelText(/username/i), 'jordan');
  userEvent.type(screen.getByLabelText(/^email$/i), 'jordan@example.com');
  userEvent.type(screen.getByLabelText(/^password$/i), 'Sup3rSecret!');
  userEvent.type(screen.getByLabelText(/confirm password/i), 'Sup3rSecret!');
  userEvent.click(screen.getByRole('button', { name: /create account/i }));

  expect(await screen.findByText(/welcome aboard, jordan/i, {}, { timeout: 2000 })).toBeInTheDocument();

  const request = {
    method: 'POST',
    body: { username: 'jordan', password: 'Sup3rSecret!' },
  };
  expect(apiRequest).toHaveBeenNthCalledWith(1, '/auth/register', request);
  expect(apiRequest).toHaveBeenNthCalledWith(2, '/auth/login', request);
});

test('registering with a taken username shows the error on that field', async () => {
  apiRequest.mockRejectedValueOnce(
    Object.assign(new Error('Username already taken'), { status: 409 })
  );

  renderAt('/register');
  userEvent.type(await screen.findByLabelText(/full name/i), 'Copy Cat');
  userEvent.type(screen.getByLabelText(/username/i), 'member');
  userEvent.type(screen.getByLabelText(/^email$/i), 'member@momentum.dev');
  userEvent.type(screen.getByLabelText(/^password$/i), 'Sup3rSecret!');
  userEvent.type(screen.getByLabelText(/confirm password/i), 'Sup3rSecret!');
  userEvent.click(screen.getByRole('button', { name: /create account/i }));

  expect(await screen.findByText(/that username is taken/i)).toBeInTheDocument();
  expect(screen.getByLabelText(/username/i)).toHaveAccessibleDescription('That username is taken.');
});

describe('validation', () => {
  test('flags mismatched passwords and bad emails', () => {
    const errors = validateRegister({
      name: 'A B',
      username: 'ab_c',
      email: 'nope',
      password: 'abcdefg1',
      confirmPassword: 'x',
    });
    expect(errors.email).toBeDefined();
    expect(errors.confirmPassword).toBeDefined();
    expect(errors.password).toBeUndefined();
  });

  test('scores password strength', () => {
    expect(passwordStrength('').score).toBe(0);
    expect(passwordStrength('Sup3rSecret!').score).toBe(4);
  });
});

test('after signing in, users return to the page they originally asked for', async () => {
  apiRequest.mockResolvedValueOnce(loginResponse('member'));
  renderAt('/profile');
  userEvent.type(await screen.findByLabelText(/email or username/i), 'member');
  userEvent.type(screen.getByLabelText(/^password$/i), 'Member123!');
  userEvent.click(screen.getByRole('button', { name: /sign in/i }));
  expect(await screen.findByRole('heading', { name: /edit profile/i }, { timeout: 2000 })).toBeInTheDocument();
});