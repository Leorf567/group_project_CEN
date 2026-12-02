import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { downloadReport, getProgress, listMissions } from '../api/momentumService';
import { AlertIcon, BoardIcon, DownloadIcon } from '../components/Icons';
import { useAuth } from '../context/AuthContext';

const PRESETS = [
  { id: '7', label: '7 days' },
  { id: '30', label: '30 days' },
  { id: '90', label: '90 days' },
  { id: 'all', label: 'All time' },
];
const MAX_DAYS = 366;
const DAY_MS = 86400000;

// completion days from the API are UTC dates, so the range works in UTC too
const isoDay = (date) => date.toISOString().slice(0, 10);
const addDays = (day, n) => isoDay(new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS));
const shortDate = (day) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });

export function rangeFor(preset, completions, today = isoDay(new Date())) {
  if (preset === 'all') return { from: completions[0]?.day ?? today, to: today };
  return { from: addDays(today, -(Number(preset) - 1)), to: today };
}

// one entry per day in the range, zero where nothing was completed
export function dailySeries(completions, from, to) {
  if (!from || !to || from > to) return [];
  const counts = new Map(completions.map((c) => [c.day, c.completed]));
  const days = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push({ day, completed: counts.get(day) || 0 });
  return days.slice(-MAX_DAYS);
}

export function StatTile({ label, value, sub, tone }) {
  return (
    <div className={`stat ${tone ? `stat--${tone}` : ''}`}>
      <span className="stat__label">{label}</span>
      <strong className="stat__value">{value}</strong>
      {sub && <span className="stat__sub">{sub}</span>}
    </div>
  );
}

export function CompletionChart({ series }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...series.map((d) => d.completed));
  const total = series.reduce((sum, d) => sum + d.completed, 0);
  const active = hover !== null ? series[hover] : null;
  const ticks = [max, Math.round(max / 2), 0].filter((v, i, a) => a.indexOf(v) === i);

  if (!series.length) return <p className="muted">Pick a start date before the end date.</p>;

  return (
    <div className="chart">
      <div className="chart__readout" aria-live="polite">
        {active ? (
          <>
            <strong>{active.completed}</strong> completed on {shortDate(active.day)}
          </>
        ) : (
          <>
            <strong>{total}</strong> completed in this range
          </>
        )}
      </div>
      <div className="chart__plot">
        <div className="chart__axis" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} style={{ bottom: `${(t / max) * 100}%` }}>{t}</span>
          ))}
        </div>
        <div className="chart__grid" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} style={{ bottom: `${(t / max) * 100}%` }} />
          ))}
        </div>
        <div className="chart__bars" onMouseLeave={() => setHover(null)}>
          {series.map((d, i) => (
            <button
              key={d.day}
              type="button"
              className={`chart__col ${hover === i ? 'is-active' : ''}`}
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              aria-label={`${shortDate(d.day)}: ${d.completed} completed`}
            >
              {d.completed > 0 && <span className="chart__bar" style={{ height: `${(d.completed / max) * 100}%` }} />}
            </button>
          ))}
        </div>
      </div>
      <div className="chart__x" aria-hidden="true">
        <span>{shortDate(series[0].day)}</span>
        {series.length > 2 && <span>{shortDate(series[Math.floor(series.length / 2)].day)}</span>}
        <span>{shortDate(series[series.length - 1].day)}</span>
      </div>
      <details className="chart__table">
        <summary>Show as table</summary>
        <table className="table">
          <thead><tr><th>Date (UTC)</th><th>Tasks completed</th></tr></thead>
          <tbody>
            {series.filter((d) => d.completed).map((d) => (
              <tr key={d.day}><td>{d.day}</td><td>{d.completed}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

function MissionProgress({ mission, progress }) {
  const { TODO = 0, IN_PROGRESS = 0, DONE = 0 } = progress?.counts || {};
  const total = TODO + IN_PROGRESS + DONE;
  const pct = (n) => (total ? (n / total) * 100 : 0);
  return (
    <li className="mission-row">
      <div className="mission-row__head">
        <Link to={`/board/${mission.id}`}>{mission.title}</Link>
        <span className="muted">
          {progress ? `${DONE}/${total} done${total ? ` · ${Math.round(pct(DONE))}%` : ''}` : '…'}
        </span>
      </div>
      <div
        className="stack-bar"
        role="img"
        aria-label={`${DONE} done, ${IN_PROGRESS} in progress, ${TODO} to do`}
      >
        {DONE > 0 && <span className="stack-bar__done" style={{ width: `${pct(DONE)}%` }} />}
        {IN_PROGRESS > 0 && <span className="stack-bar__progress" style={{ width: `${pct(IN_PROGRESS)}%` }} />}
      </div>
    </li>
  );
}

export default function Dashboard() {
  const { user, justRegistered } = useAuth();
  const [missions, setMissions] = useState(null);
  const [missionId, setMissionId] = useState('');
  const [progress, setProgress] = useState(null);
  const [perMission, setPerMission] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [preset, setPreset] = useState('30');
  const [custom, setCustom] = useState(null); // { from, to } once the user picks dates

  useEffect(() => {
    listMissions()
      .then(async (rows) => {
        setMissions(rows);
        const entries = await Promise.all(
          rows.map((m) => getProgress(m.id).then((p) => [m.id, p]).catch(() => [m.id, null]))
        );
        setPerMission(Object.fromEntries(entries));
      })
      .catch((err) => setError(err.message));
  }, []);

  // the mission filter refetches; the date range is applied here without a request
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getProgress(missionId || undefined)
      .then((p) => !cancelled && (setProgress(p), setError('')))
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [missionId]);

  const completions = useMemo(() => progress?.completions ?? [], [progress]);
  const range = custom || rangeFor(preset, completions);
  const series = useMemo(() => dailySeries(completions, range.from, range.to), [completions, range.from, range.to]);

  const counts = progress?.counts ?? { TODO: 0, IN_PROGRESS: 0, DONE: 0 };
  const total = progress?.total ?? 0;
  const donePct = total ? Math.round((counts.DONE / total) * 100) : 0;

  const pickPreset = (id) => {
    setPreset(id);
    setCustom(null);
  };
  const pickDate = (field) => (e) => {
    if (!e.target.value) return;
    setCustom({ ...range, [field]: e.target.value });
  };

  const exportCsv = () => downloadReport(missionId || undefined).catch((err) => setError(err.message));

  return (
    <div className="page">
      <section className="hero">
        <p className="eyebrow">{justRegistered ? 'Account created' : 'Dashboard'}</p>
        <h1>{justRegistered ? `Welcome aboard, ${user.username}!` : `Good to see you, ${user.username}.`}</h1>
        <p className="muted">Your progress across missions.</p>
      </section>

      {missions && !missions.length ? (
        <section className="card empty-state">
          <span className="card__icon"><BoardIcon /></span>
          <h2>No missions yet</h2>
          <p className="muted">Create a mission and add tasks to its board, and your progress shows up here.</p>
          <Link className="btn btn--primary" to="/board">Go to your board</Link>
        </section>
      ) : (
        <>
          <section className="filters" aria-label="Dashboard filters">
            <label className="filters__field">
              <span>Mission</span>
              <select className="select" value={missionId} onChange={(e) => setMissionId(e.target.value)}>
                <option value="">All my missions</option>
                {(missions || []).map((m) => (
                  <option key={m.id} value={m.id}>{m.title}</option>
                ))}
              </select>
            </label>
            <div className="segmented" role="group" aria-label="Date range">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={!custom && preset === p.id ? 'is-active' : ''}
                  aria-pressed={!custom && preset === p.id}
                  onClick={() => pickPreset(p.id)}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <label className="filters__field">
              <span>From</span>
              <input type="date" className="select" value={range.from} max={range.to} onChange={pickDate('from')} />
            </label>
            <label className="filters__field">
              <span>To</span>
              <input type="date" className="select" value={range.to} min={range.from} onChange={pickDate('to')} />
            </label>
            <button type="button" className="btn btn--ghost btn--sm filters__export" onClick={exportCsv}>
              <DownloadIcon width={16} height={16} /> Export CSV
            </button>
          </section>

          {error && <div className="banner banner--error" role="alert"><AlertIcon /> {error}</div>}

          <div className={`dash ${loading && progress ? 'is-refreshing' : ''}`}>
            <section className="stats" aria-label="Current tasks">
              <StatTile label="Total tasks" value={total} />
              <StatTile label="To Do" value={counts.TODO} />
              <StatTile label="In Progress" value={counts.IN_PROGRESS} tone="progress" />
              <StatTile label="Done" value={counts.DONE} sub={`${donePct}% complete`} tone="done" />
            </section>

            <section className="card">
              <h2>Tasks completed per day</h2>
              {progress ? <CompletionChart series={series} /> : <span className="spinner" role="status" aria-label="Loading" />}
            </section>
          </div>

          <section className="card">
            <div className="card__head">
              <h2>Missions</h2>
              <ul className="legend" aria-label="Legend">
                <li><span className="legend__key legend__key--done" /> Done</li>
                <li><span className="legend__key legend__key--progress" /> In Progress</li>
                <li><span className="legend__key legend__key--todo" /> To Do</li>
              </ul>
            </div>
            {!missions ? (
              <span className="spinner" role="status" aria-label="Loading" />
            ) : (
              <ul className="mission-list">
                {missions.map((m) => (
                  <MissionProgress key={m.id} mission={m} progress={perMission[m.id]} />
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
