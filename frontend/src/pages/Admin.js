import { ShieldIcon, UsersIcon } from '../components/Icons';
import { useAuth } from '../context/AuthContext';

// Admin-only area. The API has no user-management endpoints yet, so this
// shows what admins will get rather than a list it can't load.
export default function Admin() {
  const { user } = useAuth();

  return (
    <div className="page">
      <section className="hero">
        <p className="eyebrow">Admin</p>
        <h1>Admin tools</h1>
        <p className="muted">Signed in as @{user.username}. Only admins can see this page.</p>
      </section>

      <section className="card-grid">
        <article className="card card--feature">
          <span className="card__icon"><UsersIcon /></span>
          <h3>Manage users</h3>
          <p className="muted">See every account and promote members to admin.</p>
          <span className="tag">Needs an API endpoint</span>
        </article>
        <article className="card card--feature">
          <span className="card__icon"><ShieldIcon /></span>
          <h3>Moderate projects</h3>
          <p className="muted">Review shared projects and remove ones that break the rules.</p>
          <span className="tag">Coming soon</span>
        </article>
      </section>
    </div>
  );
}
