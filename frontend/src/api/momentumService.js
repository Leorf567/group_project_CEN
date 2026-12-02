// Client for the missions, tasks, friends, feed and progress routes.
// Request/response shapes are documented in docs/missions-and-tasks-api.md,
// docs/progress-reports-and-feedapi.md and docs/friends-and-feed-api.md.

import { API_URL, ApiError, getToken, request } from './authService';

export const STATUSES = ['TODO', 'IN_PROGRESS', 'DONE'];
export const STATUS_LABELS = { TODO: 'To Do', IN_PROGRESS: 'In Progress', DONE: 'Done' };

// --- missions and tasks ---

export const listMissions = () => request('/api/missions').then((d) => d.missions);

export const createMission = (title) =>
  request('/api/missions', { method: 'POST', body: { title } }).then((d) => d.mission);

export const listTasks = (missionId) =>
  request(`/api/tasks?missionId=${missionId}`).then((d) => d.tasks);

export const createTask = ({ missionId, title }) =>
  request('/api/tasks', { method: 'POST', body: { missionId, title, status: 'TODO' } }).then((d) => d.task);

export const updateTask = (id, changes) =>
  request(`/api/tasks/${id}`, { method: 'PATCH', body: changes }).then((d) => d.task);

// --- friends ---

export const listFriends = () => request('/api/friends');

export const searchUsers = (q) =>
  request(`/api/users?q=${encodeURIComponent(q)}`).then((d) => d.users);

export const sendFriendRequest = (username) =>
  request('/api/friends', { method: 'POST', body: { username } }).then((d) => d.friendship);

export const acceptFriendRequest = (id) =>
  request(`/api/friends/${id}`, { method: 'PATCH', body: { action: 'accept' } });

// declines or cancels a request, or removes a friend
export const removeFriendship = (id) => request(`/api/friends/${id}`, { method: 'DELETE' });

// --- feed ---

export const getFeed = () => request('/api/feed').then((d) => d.posts);

export const createPost = (body) =>
  request('/api/posts', { method: 'POST', body: { body } }).then((d) => d.post);

// --- progress ---

export const getProgress = (missionId) =>
  request(missionId ? `/api/progress?missionId=${missionId}` : '/api/progress');

// The report route answers with a CSV file, so this can't go through request().
export async function downloadReport(missionId) {
  const path = missionId ? `/api/reports?missionId=${missionId}` : '/api/reports';
  let res;
  try {
    res = await fetch(`${API_URL}${path}`, { headers: { Authorization: `Bearer ${getToken()}` } });
  } catch {
    throw new ApiError("Can't reach the server. Check that the backend is running.", 0);
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
  }
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || 'progress.csv';
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
