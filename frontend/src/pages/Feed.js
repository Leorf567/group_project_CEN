import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { createPost, getFeed } from '../api/momentumService';
import Avatar from '../components/Avatar';
import { AlertIcon, RefreshIcon, SendIcon, TrophyIcon } from '../components/Icons';
import { useAuth } from '../context/AuthContext';

const MAX_LENGTH = 500;

export function timeAgo(iso, now = Date.now()) {
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function Post({ post, isMine }) {
  const milestone = post.kind === 'milestone';
  return (
    <li className={`post ${milestone ? 'post--milestone' : ''}`}>
      <Avatar name={post.authorUsername} size={40} />
      <div className="post__content">
        <div className="post__meta">
          <strong>@{post.authorUsername}</strong>
          {isMine && <span className="tag">You</span>}
          {milestone && (
            <span className="tag tag--success"><TrophyIcon width={13} height={13} /> Milestone</span>
          )}
          <time className="muted" dateTime={post.createdAt} title={new Date(post.createdAt).toLocaleString()}>
            {timeAgo(post.createdAt)}
          </time>
        </div>
        <p className="post__body">{post.body}</p>
      </div>
    </li>
  );
}

export default function Feed() {
  const { user } = useAuth();
  const [posts, setPosts] = useState(null);
  const [draft, setDraft] = useState('');
  const [draftError, setDraftError] = useState('');
  const [error, setError] = useState('');
  const [posting, setPosting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      setPosts(await getFeed());
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const body = draft.trim();
    if (!body) {
      setDraftError("Post can't be empty");
      return;
    }
    setPosting(true);
    try {
      const post = await createPost(body);
      setPosts((ps) => [post, ...(ps || [])]);
      setDraft('');
    } catch (err) {
      setDraftError(err.message);
    } finally {
      setPosting(false);
    }
  };

  return (
    <div className="page page--narrow">
      <section className="hero hero--row">
        <div>
          <p className="eyebrow">Feed</p>
          <h1>What your crew is up to</h1>
          <p className="muted">Only you and your friends can see these posts.</p>
        </div>
        <button className="btn btn--ghost btn--sm" onClick={load} disabled={refreshing}>
          <RefreshIcon width={16} height={16} /> Refresh
        </button>
      </section>

      <form className="card composer" onSubmit={handleSubmit} noValidate>
        <Avatar name={user.username} size={40} />
        <div className={`field composer__field ${draftError ? 'field--error' : ''}`}>
          <label htmlFor="composer" className="sr-only">Share an update</label>
          <textarea
            id="composer"
            className="field__input field__textarea"
            placeholder="Share an update with your friends…"
            value={draft}
            maxLength={MAX_LENGTH}
            rows={3}
            aria-invalid={Boolean(draftError)}
            aria-describedby={draftError ? 'composer-error' : undefined}
            onChange={(e) => {
              setDraft(e.target.value);
              setDraftError('');
            }}
          />
          <div className="composer__foot">
            {draftError ? (
              <p id="composer-error" className="field__error" role="alert">{draftError}</p>
            ) : (
              <span className="field__hint">{draft.length}/{MAX_LENGTH}</span>
            )}
            <button className="btn btn--primary btn--sm" type="submit" disabled={posting}>
              <SendIcon width={15} height={15} /> Post
            </button>
          </div>
        </div>
      </form>

      {error && <div className="banner banner--error" role="alert"><AlertIcon /> {error}</div>}

      {!posts ? (
        !error && <span className="spinner spinner--lg" role="status" aria-label="Loading" />
      ) : posts.length ? (
        <ul className="feed" aria-label="Posts">
          {posts.map((post) => (
            <Post key={post.id} post={post} isMine={post.authorId === user.id} />
          ))}
        </ul>
      ) : (
        <section className="card empty-state">
          <h2>Nothing here yet</h2>
          <p className="muted">
            Post your first update above, or <Link to="/friends">add friends</Link> to see theirs.
            Finishing every task in a mission posts a milestone automatically.
          </p>
        </section>
      )}
    </div>
  );
}
