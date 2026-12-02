# Progress, reports, and feed API

All three routes use GET and take no request body. Send the login token in
the `Authorization: Bearer <token>` header. A missing or expired token
returns HTTP 401.

## GET /api/progress

Without a query parameter, this returns progress across missions owned by
the signed-in user. Add `?missionId=3` to request one mission. The caller
must own that mission or have permission to view it.

Example response from `GET /api/progress?missionId=3` (HTTP 200):

```json
{
  "scope": { "missionId": 3 },
  "total": 20,
  "counts": { "TODO": 10, "IN_PROGRESS": 5, "DONE": 5 },
  "completions": [
    { "day": "2026-11-27", "completed": 1 },
    { "day": "2026-11-28", "completed": 1 },
    { "day": "2026-11-29", "completed": 1 },
    { "day": "2026-11-30", "completed": 1 },
    { "day": "2026-12-01", "completed": 1 }
  ]
}
```

For user-wide progress, `scope` contains `userId`. Counts reflect the current
status of each task. The completion history counts each task once, on the UTC
date it first reached DONE. Reopening and finishing a task again preserves
its first completion date. For tasks already DONE when migration 0003 ran,
the migration used their last saved timestamp as an estimate.

## GET /api/reports

Uses the same scope and permission checks as `/api/progress`. The response
is a downloadable `text/csv` file. For example, `/api/reports?missionId=3`
returns `mission-3-progress.csv`. Omitting `missionId` returns a file named
for the signed-in user, such as `user-6-progress.csv`.

Example rows from the mission 3 download:

```csv
metric,status_or_utc_date,count
current_tasks,TODO,10
current_tasks,IN_PROGRESS,5
current_tasks,DONE,5
first_completions,2026-11-27,1
```

The download includes one `first_completions` row per UTC day with recorded
activity, in date order.

## GET /api/feed

Returns HTTP 200 with `{"posts":[...]}`, newest posts first. The feed includes your own posts and accepted friends’ posts (up to 100). Each post has
`id`, `authorId`, `authorUsername`, `missionId`, `kind`, `body`, and `createdAt`. If neither you nor any accepted
friends have posted, the response is `{"posts":[]}`.

When `PATCH /api/tasks/:id` marks the last open task in a mission DONE, the
API saves the task update and creates a milestone post in one transaction.
The mission owner is the author. A unique database index limits each mission
to one milestone post, including when a completion request is retried.

## Verified examples

| Check | Observed result |
|---|---|
| Seed the demo dataset twice | First run added 6 missions and 120 tasks. Second run added zero. |
| Count seeded tasks in PostgreSQL | 60 TODO, 30 IN_PROGRESS, 30 DONE |
| Request progress for mission 3 | HTTP 200 with 20 tasks |
| Request progress for seeded user 6 | HTTP 200 with 40 tasks across two missions |
| Request private mission 5 as user 6 | HTTP 403 with no task counts |
| Download mission 3 and user 6 reports | CSV totals and daily completions matched the progress responses |
| Finish the first task, finish the last task, retry | Milestone post counts for mission 9 were 0, 1, 1 |
| Read mission 9's milestone as a stranger, pending friend, accepted friend | Matching feed post counts were 0, 0, 1 |