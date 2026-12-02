// Mirrors the rules in backend/src/lib/auth.ts so most mistakes are caught
// before a round trip. The server still has the final say.
const USERNAME_RE = /^[A-Za-z0-9_]+$/;

// Returns { score: 0-4, label, checks } for the strength meter.
export function passwordStrength(password) {
  const checks = {
    length: password.length >= 8,
    mixedCase: /[a-z]/.test(password) && /[A-Z]/.test(password),
    number: /\d/.test(password),
    symbol: /[^A-Za-z0-9]/.test(password),
  };
  const score = password ? Object.values(checks).filter(Boolean).length : 0;
  const label = ['Too short', 'Weak', 'Fair', 'Good', 'Strong'][score];
  return { score, label, checks };
}

export function validateLogin({ username, password }) {
  const errors = {};
  if (!username.trim()) errors.username = 'Enter your username.';
  if (!password) errors.password = 'Enter your password.';
  return errors;
}

export function validateRegister({ username, password, confirmPassword }) {
  const errors = {};
  const name = username.trim();
  if (!name) errors.username = 'Pick a username.';
  else if (name.length < 3) errors.username = 'Username must be at least 3 characters.';
  else if (name.length > 32) errors.username = 'Username must be at most 32 characters.';
  else if (!USERNAME_RE.test(name)) errors.username = 'Use only letters, numbers and _.';

  if (!password) errors.password = 'Create a password.';
  else if (password.length < 8) errors.password = 'Use at least 8 characters.';
  else if (password.length > 72) errors.password = 'Use at most 72 characters.';

  if (!confirmPassword) errors.confirmPassword = 'Confirm your password.';
  else if (confirmPassword !== password) errors.confirmPassword = "Passwords don't match.";

  return errors;
}
