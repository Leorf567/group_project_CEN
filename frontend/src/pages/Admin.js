import { useEffect, useMemo, useState } from 'react';
import { getAdminAnalytics } from '../api/momentumService';
import { AlertIcon } from '../components/Icons';
import { useAuth } from '../context/AuthContext';
import { CompletionChart, StatTile, dailySeries, rangeFor } from './Dashboard';

const percent = (part, total) => (total ? Math.round((part / total) * 100) : 0);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Admin-only view of app-wide analytics from GET /api/admin/analytics
// (docs/admin-analytics-api.md). The route itself refuses non-admins with 403.
export default function Admin() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    getAdminAnalytics()
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // the API leaves out days with no completions, so fill in the whole 30 days
  const series = useMemo(() => {
    const completions = data?.completions ?? [];
    const { from, to } = rangeFor('30', completions);
    return dailySeries(completions, from, to);
  }, [data]);

  return (
    <div className="page">
      <section className="hero">
        <p className="eyebrow">Admin</p>
        <h1>Admin tools</h1>
        <p className="muted">App-wide analytics. Signed in as @{user.username}. Only admins can see this page.</p>
      </section>

      {error && <div className="banner banner--error" role="alert"><AlertIcon /> {error}</div>}
      {!data && !error && <span className="spinner" role="status" aria-label="Loading" />}

      {data && (
        <>
          <section className="stats" aria-label="App totals">
            <StatTile
              label="Users"
              value={data.users.total}
              sub={`${plural(data.users.admins, 'admin')}, ${plural(data.users.members, 'member')}`}
            />
            <StatTile label="Missions" value={data.missions.total} sub={`${data.missions.shared} shared`} />
            <StatTile
              label="Tasks"
              value={data.tasks.total}
              sub={`${percent(data.tasks.counts.DONE, data.tasks.total)}% done`}
              tone="done"
            />
            <StatTile label="Posts" value={data.social.posts} sub={plural(data.social.milestones, 'milestone')} tone="progress" />
          </section>

          <section className="stats" aria-label="Tasks by status">
            <StatTile label="To Do" value={data.tasks.counts.TODO} />
            <StatTile label="In Progress" value={data.tasks.counts.IN_PROGRESS} tone="progress" />
            <StatTile label="Done" value={data.tasks.counts.DONE} tone="done" />
          </section>

          <section className="stats" aria-label="Recent activity">
            <StatTile label="New users" value={data.users.newLast7Days} sub="last 7 days" />
            <StatTile label="New posts" value={data.social.postsLast7Days} sub="last 7 days" />
            <StatTile
              label="Friendships"
              value={data.social.friendships}
              sub={plural(data.social.pendingRequests, 'pending request')}
            />
          </section>

          <section className="card">
            <h2>Tasks completed per day, last 30 days</h2>
            <CompletionChart series={series} />
          </section>
        </>
      )}
    </div>
  );
}
