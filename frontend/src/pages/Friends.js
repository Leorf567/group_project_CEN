import { useCallback, useEffect, useState } from 'react';
import {
  acceptFriendRequest,
  listFriends,
  removeFriendship,
  searchUsers,
  sendFriendRequest,
} from '../api/momentumService';
import Avatar from '../components/Avatar';
import { AlertIcon, SearchIcon } from '../components/Icons';

function Person({ username, children, meta }) {
  return (
    <li className="person">
      <Avatar name={username} size={38} />
      <div className="person__info">
        <strong>@{username}</strong>
        {meta && <span className="muted">{meta}</span>}
      </div>
      <div className="person__actions">{children}</div>
    </li>
  );
}

const since = (iso) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

export default function Friends() {
  const [lists, setLists] = useState(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null); // key of the button being worked on

  const reload = useCallback(() => listFriends().then(setLists).catch((err) => setError(err.message)), []);

  useEffect(() => {
    reload();
  }, [reload]);

  // search as you type, waiting for a short pause so we don't send a request per key
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults([]);
      return undefined;
    }
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(() => {
      searchUsers(q)
        .then((users) => !cancelled && setResults(users))
        .catch((err) => !cancelled && setError(err.message))
        .finally(() => !cancelled && setSearching(false));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, lists]);

  const act = (key, fn) => async () => {
    setBusy(key);
    setError('');
    try {
      await fn();
      await reload(); // also re-runs the search so result buttons update
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  };

  const resultAction = (u) => {
    switch (u.friendState) {
      case 'friends':
        return <span className="tag tag--success">Friends</span>;
      case 'outgoing':
        return <span className="tag">Requested</span>;
      case 'incoming':
        return (
          <button className="btn btn--primary btn--sm" disabled={busy === `s${u.id}`}
            onClick={act(`s${u.id}`, () => acceptFriendRequest(u.friendshipId))}>
            Accept
          </button>
        );
      default:
        return (
          <button className="btn btn--primary btn--sm" disabled={busy === `s${u.id}`}
            onClick={act(`s${u.id}`, () => sendFriendRequest(u.username))}
            aria-label={`Add ${u.username} as a friend`}>
            Add friend
          </button>
        );
    }
  };

  return (
    <div className="page page--narrow">
      <section className="hero">
        <p className="eyebrow">Friends</p>
        <h1>Your accountability crew</h1>
        <p className="muted">Friends see your updates and milestones in their feed, and you see theirs.</p>
      </section>

      {error && (
        <div className="banner banner--error" role="alert"><AlertIcon /> {error}</div>
      )}

      <section className="card">
        <h2>Find people</h2>
        <div className="field__control">
          <SearchIcon className="field__icon" />
          <label htmlFor="friend-search" className="sr-only">Search by username</label>
          <input
            id="friend-search"
            type="search"
            className="field__input field__input--icon"
            placeholder="Search by username"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
          />
        </div>
        {query.trim() && (
          <ul className="people" aria-label="Search results" aria-busy={searching}>
            {results.map((u) => (
              <Person key={u.id} username={u.username}>{resultAction(u)}</Person>
            ))}
            {!searching && !results.length && <li className="muted people__empty">No one matches “{query.trim()}”.</li>}
          </ul>
        )}
      </section>

      {lists && (lists.incoming.length > 0 || lists.outgoing.length > 0) && (
        <section className="card">
          <h2>Requests</h2>
          <ul className="people" aria-label="Friend requests">
            {lists.incoming.map((r) => (
              <Person key={r.id} username={r.user.username} meta="Wants to be your friend">
                <button className="btn btn--primary btn--sm" disabled={busy === `a${r.id}`}
                  onClick={act(`a${r.id}`, () => acceptFriendRequest(r.id))}
                  aria-label={`Accept ${r.user.username}`}>
                  Accept
                </button>
                <button className="btn btn--ghost btn--sm" disabled={busy === `d${r.id}`}
                  onClick={act(`d${r.id}`, () => removeFriendship(r.id))}
                  aria-label={`Decline ${r.user.username}`}>
                  Decline
                </button>
              </Person>
            ))}
            {lists.outgoing.map((r) => (
              <Person key={r.id} username={r.user.username} meta="Request sent">
                <button className="btn btn--ghost btn--sm" disabled={busy === `c${r.id}`}
                  onClick={act(`c${r.id}`, () => removeFriendship(r.id))}
                  aria-label={`Cancel request to ${r.user.username}`}>
                  Cancel
                </button>
              </Person>
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <h2>Friends {lists && <span className="count">{lists.friends.length}</span>}</h2>
        {!lists ? (
          <span className="spinner" role="status" aria-label="Loading" />
        ) : lists.friends.length ? (
          <ul className="people" aria-label="Friends list">
            {lists.friends.map((f) => (
              <Person key={f.id} username={f.user.username} meta={`Friends since ${since(f.since)}`}>
                <button className="btn btn--ghost btn--sm" disabled={busy === `r${f.id}`}
                  onClick={act(`r${f.id}`, () => removeFriendship(f.id))}
                  aria-label={`Remove ${f.user.username}`}>
                  Remove
                </button>
              </Person>
            ))}
          </ul>
        ) : (
          <p className="muted">No friends yet. Search for a teammate above to send a request.</p>
        )}
      </section>
    </div>
  );
}
