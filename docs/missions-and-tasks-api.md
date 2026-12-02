# Missions and tasks API

The development API runs at `http://localhost:4000`. All six routes below
require `Authorization: Bearer <token>`. For POST and PATCH requests, send
`Content-Type: application/json`.

## Routes

| Method and path | Who can use it | Request | Success |
|---|---|---|---|
| `GET /api/missions` | Signed-in user | No body | `200` with `{"missions":[...]}` containing missions the user owns or belongs to |
| `POST /api/missions` | Signed-in user | `{"title":"Ticket 003 test mission"}` | `201` with `{"mission":{...}}`. The signed-in user becomes the owner. |
| `PATCH /api/missions/2` | Mission owner | `{"description":"Testing mission edits for Ticket 003"}` | `200` with `{"mission":{...}}` containing the updated mission |
| `GET /api/tasks?missionId=2` | Mission owner, editor, or viewer | Mission ID in the query string. No body. | `200` with `{"tasks":[...]}` ordered by position, then task ID |
| `POST /api/tasks` | Mission owner or editor | `{"missionId":2,"title":"Implement Next.js Routing","description":"Add the task routes","status":"TODO"}` | `201` with `{"task":{...}}` containing the database-assigned ID |
| `PATCH /api/tasks/2` | Mission owner or editor | `{"status":"IN_PROGRESS"}` | `200` with `{"task":{...}}` containing the saved status and updated timestamp |

Replace `2` with the relevant mission or task ID. List routes return an empty
array when the user has access and there are no matching records.

## Fields and validation

- A mission response includes `id`, `ownerId`, `title`, `description`, and `createdAt`.
- A task response includes `id`, `missionId`, `title`, `description`, `status`, `position`, `createdAt`, and `updatedAt`.
- Titles are trimmed and must contain 1–120 characters. Descriptions are optional and may be null.
- New tasks start in `TODO`. Updates accept `TODO`, `IN_PROGRESS`, or `DONE`.
- A mission update may change `title` or `description`. A task update may also change `status`. Send at least one field. Omitted fields keep their saved values.

## Example from the local test

`PATCH /api/tasks/2` with `{"status":"IN_PROGRESS"}` returned HTTP 200:

```json
{
  "task": {
    "id": 2,
    "missionId": 2,
    "title": "Implement Next.js Routing",
    "description": "Add the task routes",
    "status": "IN_PROGRESS",
    "position": 0,
    "createdAt": "2026-11-28T23:39:46.110Z",
    "updatedAt": "2026-12-01T19:12:49.022Z"
  }
}
```

A separate `GET /api/tasks?missionId=2` returned the same task with the saved
status and timestamp.

## Error responses

Errors use `{"error":"message"}`. In local testing, a task title containing
only spaces returned `400` with `{"error":"Title is required"}`. Creating a
task without a token returned `401` with `{"error":"You need to log in"}`.
Insufficient mission permissions return `403`. An unknown mission or task ID
on an update returns `404`.

## Frontend networking

The shared client is in `frontend/src/api/client.js`. It uses
`REACT_APP_API_BASE_URL`, which defaults to `http://localhost:4000/api`.
It sends the saved JWT in the Authorization header, surfaces API error
messages, and cancels requests after 10 seconds. Login, registration,
session restoration, and logout use this client.