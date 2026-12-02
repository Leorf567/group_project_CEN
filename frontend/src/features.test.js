import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes, ROUTER_FUTURE } from './App';
import { AuthProvider } from './context/AuthContext';
import { dailySeries, rangeFor } from './pages/Dashboard';
import { createSyncQueue } from './utils/syncQueue';

// In-memory stand-in for the board, friends, feed and progress routes, matching
// the JSON shapes in docs/. The signed-in user is always reda (id 1).
function fakeApi() {
  const db = {
    users: [
      { id: 1, username: 'reda', role: 'member' },
      { id: 2, username: 'nick', role: 'member' },
      { id: 3, username: 'leo', role: 'admin' },
    ],
    missions: [{ id: 10, ownerId: 1, title: 'Sprint demo', description: null }],
    tasks: [{ id: 100, missionId: 10, title: 'Write slides', status: 'TODO', position: 0 }],
    friendships: [{ id: 50, requesterId: 3, addresseeId: 1, status: 'pending', since: '2026-11-01T00:00:00Z' }],
    posts: [{ id: 7, authorId: 2, authorUsername: 'nick', kind: 'milestone', body: 'Completed mission: API', createdAt: '2026-11-30T12:00:00Z' }],
  };
  let nextId = 1000;
  const me = db.users[0];
  const json = (status, body) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });
  const userById = (id) => db.users.find((u) => u.id === id);

  const handler = jest.fn((url, { method = 'GET', body } = {}) => {
    const { pathname: path, searchParams } = new URL(url);
    const data = body ? JSON.parse(body) : {};
    const [, , resource, id] = path.split('/');

    if (path === '/api/me') return json(200, { user: me });
    if (path === '/api/missions' && method === 'GET') return json(200, { missions: db.missions.map((m) => ({ ...m })) });
    if (path === '/api/missions' && method === 'POST') {
      const mission = { id: nextId++, ownerId: me.id, title: data.title, description: null };
      db.missions.push(mission);
      return json(201, { mission });
    }
    if (path === '/api/tasks' && method === 'GET') {
      return json(200, { tasks: db.tasks.filter((t) => t.missionId === Number(searchParams.get('missionId'))) });
    }
    if (path === '/api/tasks' && method === 'POST') {
      if (!data.title?.trim()) return json(400, { error: 'Title is required' });
      const task = { id: nextId++, missionId: data.missionId, title: data.title, status: 'TODO', position: 0 };
      db.tasks.push(task);
      return json(201, { task });
    }
    if (resource === 'tasks' && method === 'PATCH') {
      const task = db.tasks.find((t) => t.id === Number(id));
      Object.assign(task, data);
      return json(200, { task: { ...task } });
    }
    if (path === '/api/progress') {
      const scoped = db.tasks.filter((t) => !searchParams.get('missionId') || t.missionId === Number(searchParams.get('missionId')));
      const count = (s) => scoped.filter((t) => t.status === s).length;
      return json(200, {
        total: scoped.length,
        counts: { TODO: count('TODO'), IN_PROGRESS: count('IN_PROGRESS'), DONE: count('DONE') },
        completions: [{ day: '2026-11-30', completed: 2 }],
      });
    }
    if (path === '/api/friends' && method === 'GET') {
      const mine = db.friendships.filter((f) => [f.requesterId, f.addresseeId].includes(me.id));
      const entry = (f) => ({ id: f.id, since: f.since, user: userById(f.requesterId === me.id ? f.addresseeId : f.requesterId) });
      return json(200, {
        friends: mine.filter((f) => f.status === 'accepted').map(entry),
        incoming: mine.filter((f) => f.status === 'pending' && f.addresseeId === me.id).map(entry),
        outgoing: mine.filter((f) => f.status === 'pending' && f.requesterId === me.id).map(entry),
      });
    }
    if (path === '/api/friends' && method === 'POST') {
      const other = db.users.find((u) => u.username === data.username);
      const friendship = { id: nextId++, requesterId: me.id, addresseeId: other.id, status: 'pending', since: new Date().toISOString() };
      db.friendships.push(friendship);
      return json(201, { friendship: { id: friendship.id, status: 'pending', user: other } });
    }
    if (resource === 'friends' && method === 'PATCH') {
      db.friendships.find((f) => f.id === Number(id)).status = 'accepted';
      return json(200, { friendship: { id: Number(id), status: 'accepted' } });
    }
    if (resource === 'friends' && method === 'DELETE') {
      db.friendships = db.friendships.filter((f) => f.id !== Number(id));
      return json(200, { ok: true });
    }
    if (path === '/api/users') {
      const q = searchParams.get('q').toLowerCase();
      const users = db.users
        .filter((u) => u.id !== me.id && u.username.includes(q))
        .map((u) => {
          const f = db.friendships.find((x) => [x.requesterId, x.addresseeId].includes(u.id));
          const friendState = !f ? 'none' : f.status === 'accepted' ? 'friends' : f.requesterId === me.id ? 'outgoing' : 'incoming';
          return { id: u.id, username: u.username, friendState, friendshipId: f?.id ?? null };
        });
      return json(200, { users });
    }
    if (path === '/api/feed') return json(200, { posts: [...db.posts].reverse() });
    if (path === '/api/posts') {
      if (!data.body?.trim()) return json(400, { error: "Post can't be empty" });
      const post = { id: nextId++, authorId: me.id, authorUsername: me.username, kind: 'update', body: data.body.trim(), createdAt: new Date().toISOString() };
      db.posts.push(post);
      return json(201, { post });
    }
    return json(404, { error: 'Not found' });
  });
  return { handler, db };
}

let api;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('momentum.token', 'tok-reda');
  api = fakeApi();
  global.fetch = api.handler;
});

function renderAt(path) {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]} future={ROUTER_FUTURE}>
        <AppRoutes />
      </MemoryRouter>
    </AuthProvider>
  );
}

const calls = (method, pathPart) =>
  api.handler.mock.calls.filter(([url, opts = {}]) => (opts.method || 'GET') === method && url.includes(pathPart));

describe('Kanban board', () => {
  test('TC-KAN-001: adding a task puts its card in To Do right away and saves it', async () => {
    renderAt('/board');
    const todo = await screen.findByRole('region', { name: 'To Do' });
    await within(todo).findByText('Write slides');

    userEvent.type(within(todo).getByLabelText('Task title'), 'Implement Next.js Routing');
    userEvent.click(within(todo).getByRole('button', { name: /add/i }));

    // the card shows before the API answers
    expect(within(todo).getByText('Implement Next.js Routing')).toBeInTheDocument();

    // postcondition: the task was saved in TODO for this mission
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/all changes saved/i));
    expect(api.db.tasks).toContainEqual(
      expect.objectContaining({ title: 'Implement Next.js Routing', status: 'TODO', missionId: 10 })
    );
  });

  test('TC-KAN-002: an empty title turns the field red with "Title is required"', async () => {
    renderAt('/board/10');
    const todo = await screen.findByRole('region', { name: 'To Do' });
    await within(todo).findByText('Write slides');
    const before = api.db.tasks.length;

    userEvent.type(within(todo).getByLabelText('Task title'), '   ');
    userEvent.click(within(todo).getByRole('button', { name: /add/i }));

    expect(within(todo).getByRole('alert')).toHaveTextContent('Title is required');
    expect(within(todo).getByLabelText('Task title')).toHaveAttribute('aria-invalid', 'true');
    expect(within(todo).getByLabelText('Task title').closest('.field')).toHaveClass('field--error');
    expect(calls('POST', '/api/tasks')).toHaveLength(0);
    expect(api.db.tasks).toHaveLength(before);
  });

  test('moving a card updates the UI at once and saves the status', async () => {
    renderAt('/board/10');
    await screen.findByText('Write slides');
    userEvent.click(screen.getByRole('button', { name: 'Move "Write slides" to In Progress' }));

    // moved before the request finishes, and shown as saving until it does
    const card = within(screen.getByRole('region', { name: 'In Progress' })).getByTestId('task-card');
    expect(card).toHaveTextContent('Write slides');
    expect(card).toHaveTextContent('Saving…');
    expect(within(screen.getByRole('region', { name: 'To Do' })).queryByText('Write slides')).toBeNull();
    await waitFor(() => expect(api.db.tasks[0].status).toBe('IN_PROGRESS'));
  });

  test('dragging a card onto another column moves it', async () => {
    renderAt('/board/10');
    await screen.findByText('Write slides');
    const done = screen.getByRole('region', { name: 'Done' });
    const dataTransfer = { getData: () => '100', setData: () => {}, dropEffect: 'move' };

    fireEvent.dragOver(done, { dataTransfer });
    fireEvent.drop(done, { dataTransfer });

    expect(within(done).getByText('Write slides')).toBeInTheDocument();
    await waitFor(() => expect(api.db.tasks[0].status).toBe('DONE'));
    expect(calls('PATCH', '/api/tasks/100')[0][1].body).toBe(JSON.stringify({ status: 'DONE' }));
  });

  test('a move the server refuses is rolled back with a message', async () => {
    const real = api.handler.getMockImplementation();
    api.handler.mockImplementation((url, opts = {}) =>
      opts.method === 'PATCH'
        ? Promise.resolve({ ok: false, status: 403, json: () => Promise.resolve({ error: "You don't have access to this mission" }) })
        : real(url, opts)
    );
    renderAt('/board/10');
    await screen.findByText('Write slides');
    userEvent.click(screen.getByRole('button', { name: 'Move "Write slides" to In Progress' }));

    expect(await screen.findByText(/you don't have access/i)).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'To Do' })).getByText('Write slides')).toBeInTheDocument();
  });

  test('creating a mission opens its empty board', async () => {
    renderAt('/board');
    userEvent.click(await screen.findByRole('button', { name: /new mission/i }));
    userEvent.type(screen.getByLabelText('Mission title'), 'Capstone');
    userEvent.click(screen.getByRole('button', { name: /create mission/i }));

    await waitFor(() => expect(screen.getByLabelText('Mission')).toHaveDisplayValue('Capstone'));
    expect(api.db.missions.map((m) => m.title)).toContain('Capstone');
  });
});

describe('sync queue', () => {
  test('runs jobs in order and retries network failures before moving on', async () => {
    const order = [];
    let failures = 2;
    const queue = createSyncQueue({ delay: () => Promise.resolve() });
    const onSuccess = jest.fn();

    queue.push({
      run: () => {
        order.push('a');
        if (failures-- > 0) return Promise.reject(Object.assign(new Error('offline'), { status: 0 }));
        return Promise.resolve('saved-a');
      },
      onSuccess,
    });
    queue.push({ run: () => order.push('b') && Promise.resolve('saved-b') });

    await waitFor(() => expect(queue.status().pending).toBe(0));
    expect(order).toEqual(['a', 'a', 'a', 'b']);
    expect(onSuccess).toHaveBeenCalledWith('saved-a');
  });

  test('drops a job the server rejects and reports it', async () => {
    const queue = createSyncQueue();
    const onError = jest.fn();
    const after = jest.fn(() => Promise.resolve());
    queue.push({ run: () => Promise.reject(Object.assign(new Error('nope'), { status: 403 })), onError });
    queue.push({ run: after });
    await waitFor(() => expect(after).toHaveBeenCalled());
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ status: 403 }));
  });
});

describe('friends', () => {
  test('accepting an incoming request moves them to the friends list', async () => {
    renderAt('/friends');
    userEvent.click(await screen.findByRole('button', { name: 'Accept leo' }));
    const list = await screen.findByRole('list', { name: 'Friends list' });
    expect(within(list).getByText('@leo')).toBeInTheDocument();
    expect(api.db.friendships[0].status).toBe('accepted');
  });

  test('declining an incoming request removes it', async () => {
    renderAt('/friends');
    userEvent.click(await screen.findByRole('button', { name: 'Decline leo' }));
    await waitFor(() => expect(screen.queryByRole('list', { name: 'Friend requests' })).not.toBeInTheDocument());
    expect(api.db.friendships).toHaveLength(0);
  });

  test('searching for a user and sending a request', async () => {
    renderAt('/friends');
    userEvent.type(await screen.findByLabelText(/search by username/i), 'nic');
    userEvent.click(await screen.findByRole('button', { name: 'Add nick as a friend' }));

    const requests = screen.getByRole('list', { name: 'Friend requests' });
    expect(await within(requests).findByText('@nick')).toBeInTheDocument();
    expect(within(requests).getByText('Request sent')).toBeInTheDocument();
    expect(api.db.friendships.at(-1)).toMatchObject({ requesterId: 1, addresseeId: 2, status: 'pending' });
  });
});

describe('feed', () => {
  test('TC-SOC-001: posting a text update puts it at the top of the feed', async () => {
    renderAt('/feed');
    await screen.findByText('Completed mission: API');

    userEvent.type(screen.getByLabelText('Share an update'), 'Board is done!');
    userEvent.click(screen.getByRole('button', { name: /post/i }));

    const list = screen.getByRole('list', { name: 'Posts' });
    await within(list).findByText('Board is done!');
    const fresh = within(list).getAllByRole('listitem');
    expect(within(fresh[0]).getByText('Board is done!')).toBeInTheDocument();
    expect(within(fresh[1]).getByText('Milestone')).toBeInTheDocument();
    expect(api.db.posts.at(-1)).toMatchObject({ authorId: 1, kind: 'update', body: 'Board is done!' });
  });

  test('an empty post is blocked before calling the API', async () => {
    renderAt('/feed');
    await screen.findByText('Completed mission: API');
    userEvent.click(screen.getByRole('button', { name: /post/i }));
    expect(screen.getByRole('alert')).toHaveTextContent("Post can't be empty");
    expect(calls('POST', '/api/posts')).toHaveLength(0);
  });
});

describe('dashboard', () => {
  test('shows per-status counts and refetches when the mission filter changes', async () => {
    api.db.missions.push({ id: 11, ownerId: 1, title: 'Other', description: null });
    api.db.tasks.push({ id: 101, missionId: 11, title: 'x', status: 'DONE', position: 0 });
    renderAt('/dashboard');

    const stats = await screen.findByRole('region', { name: 'Current tasks' });
    await waitFor(() => expect(within(stats).getByText('Total tasks').nextSibling).toHaveTextContent('2'));

    await act(async () => {
      userEvent.selectOptions(screen.getByLabelText('Mission'), '11');
    });
    await waitFor(() => expect(within(stats).getByText('Total tasks').nextSibling).toHaveTextContent('1'));
    expect(calls('GET', '/api/progress?missionId=11').length).toBeGreaterThan(0);
  });

  test('builds a zero-filled daily series for the date range', () => {
    const completions = [{ day: '2026-11-28', completed: 3 }, { day: '2026-11-30', completed: 1 }];
    expect(rangeFor('7', completions, '2026-12-01')).toEqual({ from: '2026-11-25', to: '2026-12-01' });
    expect(rangeFor('all', completions, '2026-12-01')).toEqual({ from: '2026-11-28', to: '2026-12-01' });
    expect(dailySeries(completions, '2026-11-28', '2026-12-01')).toEqual([
      { day: '2026-11-28', completed: 3 },
      { day: '2026-11-29', completed: 0 },
      { day: '2026-11-30', completed: 1 },
      { day: '2026-12-01', completed: 0 },
    ]);
    expect(dailySeries(completions, '2026-12-02', '2026-12-01')).toEqual([]);
  });
});
