# Friends, posts and feed API

Ticket 005. Every route needs `Authorization: Bearer <token>`; a missing or
expired token returns `401`. Send `Content-Type: application/json` on POST and
PATCH. Errors use `{"error":"message"}`.

## Routes

| Method and path | Request | Success |
|---|---|---|
| `GET /api/users?q=zebo` | Search text in the query string | `200` with `{"users":[...]}`, up to 10 matches, never yourself |
| `GET /api/friends` | No body | `200` with `{"friends":[...],"incoming":[...],"outgoing":[...]}` |
| `POST /api/friends` | `{"username":"nick"}` | `201` with the pending request, or `200` with an accepted friendship if nick had already asked you |
| `PATCH /api/friends/3` | `{"action":"accept"}` | `200` with `{"friendship":{"id":3,"status":"accepted"}}`. Only the person who received the request can accept. |
| `DELETE /api/friends/3` | No body | `200` with `{"ok":true}`. Declines or cancels a request, or removes a friend. Either person can do it. |
| `POST /api/posts` | `{"body":"Finished the board!"}` | `201` with `{"post":{...}}` |
| `GET /api/feed` | No body | `200` with `{"posts":[...]}`, newest first, up to 100 |

## Shapes

A search result:

```json
{ "id": 3, "username": "nick", "friendState": "none", "friendshipId": null }
```

`friendState` is `none`, `friends`, `outgoing` (you asked them) or `incoming`
(they asked you). `friendshipId` is set whenever a request or friendship exists,
so the client can accept or remove it.

An entry in `friends`, `incoming` or `outgoing`:

```json
{ "id": 3, "since": "2026-12-01T19:20:00.000Z", "user": { "id": 3, "username": "nick" } }
```

`id` is the friendship id used by `PATCH` and `DELETE`. `since` is when the
request was accepted, or when it was sent if it is still pending.

A post:

```json
{
  "id": 12,
  "authorId": 4,
  "authorUsername": "zebo_dev",
  "missionId": null,
  "kind": "update",
  "body": "Finished the board!",
  "createdAt": "2026-12-01T19:25:00.000Z"
}
```

`kind` is `update` for posts people write and `milestone` for posts the API
creates when a mission's last task moves to Done (see
`progress-reports-and-feedapi.md`).

## Rules

- The feed shows the signed-in user's own posts and posts by accepted friends.
  Pending requests and strangers never appear.
- Post bodies are trimmed and must be 1–500 characters: an empty body returns
  `400` with `"Post can't be empty"`.
- Usernames are matched without regard to case. In search, `_` and `%` are
  literal characters, not wildcards.
- `POST /api/friends` returns `404` for an unknown username, `400` for yourself,
  and `409` if you're already friends or already sent a request.
- `PATCH` and `DELETE` on a friendship you aren't part of return `404`, and
  nothing changes.
