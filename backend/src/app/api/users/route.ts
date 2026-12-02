import { pool } from "@/db";
import { requireUser } from "@/lib/auth";
import { handle } from "@/lib/http";

// GET /api/users?q=ze finds people to add as friends, with where each one stands with you
export const GET = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim();
  if (!q) return Response.json({ users: [] });

  // escape LIKE wildcards so "_" in a search means a literal underscore
  const pattern = `%${q.replace(/[\\%_]/g, "\\$&")}%`;

  const { rows } = await pool.query(
    `SELECT u.id,
            u.username,
            CASE
              WHEN f.id IS NULL THEN 'none'
              WHEN f.status = 'accepted' THEN 'friends'
              WHEN f.requester_id = $1 THEN 'outgoing'
              ELSE 'incoming'
            END AS "friendState",
            f.id AS "friendshipId"
     FROM users u
     LEFT JOIN friendships f
       ON least(f.requester_id, f.addressee_id) = least(u.id, $1)
      AND greatest(f.requester_id, f.addressee_id) = greatest(u.id, $1)
     WHERE u.id <> $1 AND u.username ILIKE $2
     ORDER BY lower(u.username) = lower($3) DESC, lower(u.username)
     LIMIT 10`,
    [user.id, pattern, q],
  );

  return Response.json({ users: rows });
});
