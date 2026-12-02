import { useNavigate } from 'react-router-dom';
import Avatar from '../components/Avatar';
import { LogoutIcon, ShieldIcon } from '../components/Icons';
import { useAuth } from '../context/AuthContext';

export default function Profile() {
  const { user, isAdmin, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="page page--narrow">
      <section className="card profile-head">
        <Avatar name={user.username} size={72} />
        <div className="profile-head__info">
          <h1>@{user.username}</h1>
          <div className="profile-head__meta">
            <span className={`role role--${user.role}`}>
              {isAdmin && <ShieldIcon width={14} height={14} />} {user.role}
            </span>
            <span className="muted">User #{user.id}</span>
          </div>
        </div>
      </section>

      <section className="card">
        <h2>Account</h2>
        <dl className="details">
          <div><dt>Username</dt><dd>{user.username}</dd></div>
          <div><dt>Account type</dt><dd className="capitalize">{user.role}</dd></div>
        </dl>
      </section>

      <section className="card card--row">
        <div>
          <h2>Sign out</h2>
          <p className="muted">End your session. Your sign-in token stops working right away.</p>
        </div>
        <button className="btn btn--danger" onClick={handleLogout}>
          <LogoutIcon /> Log out
        </button>
      </section>
    </div>
  );
}
