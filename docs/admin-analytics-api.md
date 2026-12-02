# Admin analytics API

Ticket 007 (PBI 11 Admin Analytics View). One admin-only route with app-wide numbers
for the Admin page. It only returns counts, never mission titles or post text, and
being an admin gives no extra access to other people's missions.

## GET /api/admin/analytics

Needs `Authorization: Bearer <token>` for a user whose role is `admin`.

| Status | When |
|---|---|
| 200 | The caller is an admin |
| 401 | No token, or an expired or logged-out one |
| 403 | The caller is a member: `{ "error": "Admins only" }` |

Response `200`:

```json
{
  "users": { "total": 3, "admins": 1, "members": 2, "newLast7Days": 3 },
  "missions": { "total": 2, "shared": 1 },
  "tasks": { "total": 4, "counts": { "TODO": 2, "IN_PROGRESS": 1, "DONE": 1 } },
  "social": { "friendships": 1, "pendingRequests": 1, "posts": 2, "milestones": 1, "postsLast7Days": 2 },
  "completions": [{ "day": "2026-12-01", "completed": 1 }]
}
```

| Field | Meaning |
|---|---|
| `users.newLast7Days` | Accounts created in the last 7 days |
| `missions.shared` | Missions with at least one editor or viewer besides the owner |
| `tasks.counts` | Current tasks per status, across every mission |
| `social.friendships` | Accepted friendships |
| `social.pendingRequests` | Friend requests nobody has answered yet |
| `social.milestones` | Auto-posted "Completed mission" posts |
| `social.postsLast7Days` | Posts of either kind from the last 7 days |
| `completions` | First completions per UTC day for the last 30 days, from the same `task_completions` data as `/api/progress`. Days with none are left out |
