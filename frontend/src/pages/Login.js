import { useState } from 'react';
import { Link } from 'react-router-dom';
import AuthLayout from '../components/AuthLayout';
import FormField from '../components/FormField';
import { AlertIcon, AtIcon, LockIcon } from '../components/Icons';
import { useAuth } from '../context/AuthContext';
import { validateLogin } from '../utils/validation';

// Accounts from `npm run db:seed` (backend/scripts/seed.ts). Their password is the
// backend SEED_PASSWORD; set it as REACT_APP_DEMO_PASSWORD in frontend/.env.local to
// show these buttons, so no password lives in the code. Hidden in production builds.
const DEMO_PASSWORD = process.env.REACT_APP_DEMO_PASSWORD;
const DEMO_ACCOUNTS =
  process.env.NODE_ENV === 'production' || !DEMO_PASSWORD
    ? []
    : [
        { label: 'Admin', username: 'admin_reda' },
        { label: 'Member', username: 'nick' },
      ];

export default function Login() {
  const { login } = useAuth();

  const [form, setForm] = useState({ username: '', password: '', remember: true });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const update = (field) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((f) => ({ ...f, [field]: value }));
    if (errors[field]) setErrors((errs) => ({ ...errs, [field]: undefined }));
    setFormError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const found = validateLogin(form);
    setErrors(found);
    if (Object.keys(found).length) return;

    setSubmitting(true);
    try {
      await login(form); // <GuestOnly> redirects once the user is set
    } catch (err) {
      setFormError(err.message || 'Something went wrong. Please try again.');
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to pick up where you left off."
      footer={<>New to Momentum? <Link to="/register">Create an account</Link></>}
    >
      {formError && (
        <div className="banner banner--error" role="alert">
          <AlertIcon /> {formError}
        </div>
      )}

      <form className="form" onSubmit={handleSubmit} noValidate>
        <FormField
          label="Username"
          icon={AtIcon}
          name="username"
          autoComplete="username"
          placeholder="your_username"
          value={form.username}
          onChange={update('username')}
          error={errors.username}
          autoFocus
        />
        <FormField
          label="Password"
          icon={LockIcon}
          type="password"
          name="password"
          autoComplete="current-password"
          placeholder="••••••••"
          value={form.password}
          onChange={update('password')}
          error={errors.password}
          trailing={
            <button
              type="button"
              className="link-button"
              onClick={() => setFormError('Password reset isn’t available yet. Ask an admin for help.')}
            >
              Forgot password?
            </button>
          }
        />

        <label className="checkbox">
          <input type="checkbox" checked={form.remember} onChange={update('remember')} />
          <span>Keep me signed in</span>
        </label>

        <button type="submit" className="btn btn--primary btn--block" disabled={submitting}>
          {submitting ? <><span className="spinner" /> Signing in…</> : 'Sign in'}
        </button>
      </form>

      {DEMO_ACCOUNTS.length > 0 && (
        <div className="demo">
          <span className="demo__label">Try a demo account</span>
          <div className="demo__buttons">
            {DEMO_ACCOUNTS.map((acct) => (
              <button
                key={acct.label}
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => {
                  setForm((f) => ({ ...f, username: acct.username, password: DEMO_PASSWORD }));
                  setErrors({});
                  setFormError('');
                }}
              >
                {acct.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </AuthLayout>
  );
}
