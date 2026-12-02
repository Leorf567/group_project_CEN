import { pool } from "@/db";
import { requireUser } from "@/lib/auth";
import { HttpError, handle, readJson } from "@/lib/http";
import { friendRequest } from "@/lib/social";

// GET /api/friends returns accepted friends and pending requests in both directions
export const GET = handle(async (req: Request) => {
  const { user } = await requireUser(req);

  const { rows } = await pool.query(
    `SELECT f.id,
            f.status,
            f.requester_id = $1 AS "sentByMe",
            COALESCE(f.accepted_at, f.created_at) AS since,
            u.id AS "userId",
            u.username
     FROM friendships f
     JOIN users u ON u.id = CASE WHEN f.requester_id = $1 THEN f.addressee_id ELSE f.requester_id END
     WHERE $1 IN (f.requester_id, f.addressee_id)
     ORDER BY lower(u.username)`,
    [user.id],
  );

  const entry = (r: (typeof rows)[number]) => ({
    id: r.id,
    since: r.since,
    user: { id: r.userId, username: r.username },
  });

  return Response.json({
    friends: rows.filter((r) => r.status === "accepted").map(entry),
    incoming: rows.filter((r) => r.status === "pending" && !r.sentByMe).map(entry),
    outgoing: rows.filter((r) => r.status === "pending" && r.sentByMe).map(entry),
  });
});

// POST /api/friends sends a request by username. If they already asked you, this accepts it.
export const POST = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  const { username } = friendRequest.parse(await readJson(req));

  const { rows: found } = await pool.query<{ id: number; username: string }>(
    "SELECT id, username FROM users WHERE lower(username) = lower($1)",
    [username],
  );
  const other = found[0];
  if (!other) throw new HttpError(404, "No user with that username");
  if (other.id === user.id) throw new HttpError(400, "You can't add yourself as a friend");

  const { rows: existing } = await pool.query(
    `SELECT id, status, requester_id AS "requesterId" FROM friendships
     WHERE least(requester_id, addressee_id) = least($1::int, $2::int)
       AND greatest(requester_id, addressee_id) = greatest($1::int, $2::int)`,
    [user.id, other.id],
  );
  const pair = existing[0];

  if (pair?.status === "accepted") throw new HttpError(409, `You're already friends with ${other.username}`);
  if (pair && pair.requesterId === user.id) throw new HttpError(409, "Friend request already sent");

  if (pair) {
    const { rows } = await pool.query(
      `UPDATE friendships SET status = 'accepted', accepted_at = now()
       WHERE id = $1 RETURNING id, status`,
      [pair.id],
    );
    return Response.json({ friendship: { ...rows[0], user: other } });
  }

  // the unique pair index catches two people sending requests at the same moment
  const { rows } = await pool.query(
    `INSERT INTO friendships (requester_id, addressee_id) VALUES ($1, $2)
     ON CONFLICT DO NOTHING RETURNING id, status`,
    [user.id, other.id],
  );
  if (!rows[0]) throw new HttpError(409, "Friend request already sent");
  return Response.json({ friendship: { ...rows[0], user: other } }, { status: 201 });
});
