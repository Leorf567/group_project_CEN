import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  STATUSES,
  STATUS_LABELS,
  createMission,
  createTask,
  listMissions,
  listTasks,
  updateTask,
} from '../api/momentumService';
import { AlertIcon, BoardIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon, PlusIcon, XIcon } from '../components/Icons';
import { FullPageSpinner } from '../components/RouteGuards';
import { useAuth } from '../context/AuthContext';
import { createSyncQueue } from '../utils/syncQueue';

let tempCounter = 0;

// One title input with the "Title is required" rule shared by the task and mission forms.
// focusOnMount moves focus into the input when the form is opened by a click, instead of
// the autoFocus attribute (which hurts accessibility on page load).
function TitleForm({ label, placeholder, submitLabel, onSubmit, onCancel, focusOnMount }) {
  const id = useId();
  const inputRef = useRef(null);
  const [title, setTitle] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (focusOnMount) inputRef.current?.focus();
  }, [focusOnMount]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setError('Title is required');
      return;
    }
    setBusy(true);
    try {
      await onSubmit(trimmed);
      setTitle('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="title-form" onSubmit={handleSubmit} noValidate>
      <div className={`field ${error ? 'field--error' : ''}`}>
        <label htmlFor={id} className="sr-only">{label}</label>
        <input
          id={id}
          ref={inputRef}
          className="field__input"
          placeholder={placeholder}
          value={title}
          maxLength={120}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => {
            setTitle(e.target.value);
            setError('');
          }}
        />
        {error && <p id={`${id}-error`} className="field__error" role="alert">{error}</p>}
      </div>
      <div className="title-form__actions">
        <button className="btn btn--primary btn--sm" type="submit" disabled={busy}>
          <PlusIcon width={16} height={16} /> {submitLabel}
        </button>
        {onCancel && (
          <button className="btn btn--ghost btn--sm" type="button" onClick={onCancel}>Cancel</button>
        )}
      </div>
    </form>
  );
}

function SyncStatus({ pending, offline }) {
  let text = 'All changes saved';
  if (offline) text = 'Offline, retrying…';
  else if (pending) text = `Saving ${pending} change${pending === 1 ? '' : 's'}…`;
  return (
    <span className={`sync-pill ${offline ? 'sync-pill--offline' : ''}`} role="status" aria-live="polite">
      {pending ? <span className="spinner spinner--xs" /> : <CheckIcon width={14} height={14} />} {text}
    </span>
  );
}

function TaskCard({ task, onMove }) {
  const index = STATUSES.indexOf(task.status);
  const prev = STATUSES[index - 1];
  const next = STATUSES[index + 1];

  return (
    <article
      className={`task-card ${task._sync ? 'task-card--saving' : ''}`}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', String(task.id));
        e.dataTransfer.effectAllowed = 'move';
      }}
      data-testid="task-card"
    >
      <p className="task-card__title">{task.title}</p>
      <div className="task-card__foot">
        <span className="task-card__sync">{task._sync ? 'Saving…' : ''}</span>
        <div className="task-card__moves">
          {prev && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => onMove(task.id, prev)}
              aria-label={`Move "${task.title}" to ${STATUS_LABELS[prev]}`}
            >
              <ChevronLeftIcon width={16} height={16} />
            </button>
          )}
          {next && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => onMove(task.id, next)}
              aria-label={`Move "${task.title}" to ${STATUS_LABELS[next]}`}
            >
              <ChevronRightIcon width={16} height={16} />
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

// The board for one mission. Changes show up at once and are saved through the queue.
function MissionBoard({ mission, queue }) {
  const [tasks, setTasks] = useState(null);
  const [error, setError] = useState('');
  const [over, setOver] = useState(null);
  const idMap = useRef(new Map()); // temporary card id -> id the database assigned

  useEffect(() => {
    let cancelled = false;
    listTasks(mission.id)
      .then((rows) => !cancelled && setTasks(rows))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [mission.id]);

  const matches = (task, id) => task.id === id || task.id === idMap.current.get(id);
  const patch = (id, fn) => setTasks((ts) => ts && ts.map((t) => (matches(t, id) ? fn(t) : t)));

  const addTask = (title) => {
    const tempId = `tmp-${++tempCounter}`;
    setTasks((ts) => [
      ...ts,
      { id: tempId, missionId: mission.id, title, description: null, status: 'TODO', _v: 0, _sync: 1 },
    ]);
    queue.push({
      run: () => createTask({ missionId: mission.id, title }),
      onSuccess: (saved) => {
        idMap.current.set(tempId, saved.id);
        // keep the local status: the card may have been moved while it was saving
        patch(tempId, (t) => ({ ...saved, status: t.status, _v: t._v, _sync: t._sync - 1 }));
      },
      onError: (err) => {
        setTasks((ts) => ts && ts.filter((t) => t.id !== tempId));
        setError(`Couldn't save "${title}": ${err.message}`);
      },
    });
  };

  const moveTask = (id, status) => {
    const task = tasks.find((t) => matches(t, id));
    if (!task || task.status === status) return;
    const from = task.status;
    const version = (task._v || 0) + 1;
    patch(id, (t) => ({ ...t, status, _v: version, _sync: (t._sync || 0) + 1 }));

    queue.push({
      run: () => {
        const target = idMap.current.get(id) ?? id;
        // still a temporary id here means creating it failed, nothing to update
        if (typeof target === 'string') return Promise.resolve(null);
        return updateTask(target, { status });
      },
      onSuccess: (saved) =>
        patch(id, (t) => ({ ...(saved && t._v === version ? saved : t), _v: t._v, _sync: t._sync - 1 })),
      onError: (err) => {
        // only undo if nothing newer happened to this card in the meantime
        patch(id, (t) => ({ ...t, status: t._v === version ? from : t.status, _sync: t._sync - 1 }));
        setError(`Couldn't move "${task.title}": ${err.message}`);
      },
    });
  };

  const handleDrop = (status) => (e) => {
    e.preventDefault();
    setOver(null);
    const id = e.dataTransfer.getData('text/plain');
    const task = tasks?.find((t) => String(t.id) === id);
    if (task) moveTask(task.id, status);
  };

  if (!tasks && !error) return <FullPageSpinner />;

  return (
    <>
      {error && (
        <div className="banner banner--error" role="alert">
          <AlertIcon /> <span className="banner__text">{error}</span>
          <button className="icon-btn" onClick={() => setError('')} aria-label="Dismiss">
            <XIcon width={16} height={16} />
          </button>
        </div>
      )}
      {tasks && (
        <div className="board">
          {STATUSES.map((status) => {
            const cards = tasks.filter((t) => t.status === status);
            return (
              <section
                key={status}
                className={`column column--${status.toLowerCase()} ${over === status ? 'column--over' : ''}`}
                aria-label={STATUS_LABELS[status]}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (over !== status) setOver(status);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget)) setOver(null);
                }}
                onDrop={handleDrop(status)}
              >
                <header className="column__head">
                  <h2>{STATUS_LABELS[status]}</h2>
                  <span className="column__count">{cards.length}</span>
                </header>
                {status === 'TODO' && (
                  <TitleForm label="Task title" placeholder="Add a task…" submitLabel="Add" onSubmit={addTask} />
                )}
                <div className="column__cards">
                  {cards.map((task) => (
                    <TaskCard key={task.id} task={task} onMove={moveTask} />
                  ))}
                  {!cards.length && <p className="column__empty">Drop tasks here</p>}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}

export default function Board() {
  const { user } = useAuth();
  const { missionId: param } = useParams();
  const navigate = useNavigate();
  const missionId = param ? Number(param) : null;

  const [missions, setMissions] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [creating, setCreating] = useState(false);

  // one queue for the whole page so switching missions doesn't drop unsaved moves
  const queueRef = useRef(null);
  if (!queueRef.current) queueRef.current = createSyncQueue();
  const queue = queueRef.current;
  const [sync, setSync] = useState(queue.status());

  useEffect(() => {
    const unsubscribe = queue.subscribe(setSync);
    return () => {
      unsubscribe();
    };
  }, [queue]);

  // warn before closing the tab while changes are still being sent
  useEffect(() => {
    if (!sync.pending) return undefined;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [sync.pending]);

  useEffect(() => {
    listMissions()
      .then(setMissions)
      .catch((err) => setLoadError(err.message));
  }, []);

  useEffect(() => {
    if (missions?.length && !missions.some((m) => m.id === missionId)) {
      navigate(`/board/${missions[0].id}`, { replace: true });
    }
  }, [missions, missionId, navigate]);

  const addMission = async (title) => {
    const mission = await createMission(title);
    setMissions((ms) => [...ms, mission]);
    setCreating(false);
    navigate(`/board/${mission.id}`);
  };

  if (loadError) {
    return (
      <div className="page">
        <div className="banner banner--error" role="alert"><AlertIcon /> {loadError}</div>
      </div>
    );
  }
  if (!missions) return <FullPageSpinner />;

  const mission = missions.find((m) => m.id === missionId);

  if (!missions.length) {
    return (
      <div className="page page--narrow">
        <section className="card empty-state">
          <span className="card__icon"><BoardIcon /></span>
          <h1>Create your first mission</h1>
          <p className="muted">A mission is a goal you’re working toward. Break it into tasks on its board.</p>
          <TitleForm label="Mission title" placeholder="e.g. Ship the Sprint 2 demo" submitLabel="Create mission" onSubmit={addMission} />
        </section>
      </div>
    );
  }

  return (
    <div className="page page--wide">
      <section className="board-head">
        <div className="board-head__title">
          <p className="eyebrow">Mission board</p>
          <div className="board-head__picker">
            <label htmlFor="mission-picker" className="sr-only">Mission</label>
            <select
              id="mission-picker"
              className="select select--title"
              value={missionId ?? ''}
              onChange={(e) => navigate(`/board/${e.target.value}`)}
            >
              {missions.map((m) => (
                <option key={m.id} value={m.id}>{m.title}</option>
              ))}
            </select>
            {mission && mission.ownerId !== user.id && <span className="tag">Shared with you</span>}
          </div>
        </div>
        <div className="board-head__actions">
          <SyncStatus {...sync} />
          {!creating && (
            <button className="btn btn--ghost btn--sm" onClick={() => setCreating(true)}>
              <PlusIcon width={16} height={16} /> New mission
            </button>
          )}
        </div>
      </section>

      {creating && (
        <section className="card card--tight">
          <TitleForm
            label="Mission title"
            placeholder="Name your new mission"
            submitLabel="Create mission"
            onSubmit={addMission}
            onCancel={() => setCreating(false)}
            focusOnMount
          />
        </section>
      )}

      {mission && <MissionBoard key={mission.id} mission={mission} queue={queue} />}
    </div>
  );
}
