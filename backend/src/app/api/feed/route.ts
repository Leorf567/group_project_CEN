import { pool } from "@/db";
import { requireUser } from "@/lib/auth";
import { handle } from "@/lib/http";

export const GET = handle(async (req: Request) => {
  const { user } = await requireUser(req);

  // a friendship can be requested by either person
  const { rows } = await pool.query(
    `SELECT p.id,
            p.author_id AS "authorId",
            p.mission_id AS "missionId",
            p.kind,
            p.body,
            p.created_at AS "createdAt"
     FROM posts p
     WHERE EXISTS (
       SELECT 1
       FROM friendships f
       WHERE f.status = 'accepted'
         AND (
           (f.requester_id = $1 AND f.addressee_id = p.author_id)
           OR
           (f.addressee_id = $1 AND f.requester_id = p.author_id)
         )
     )
     ORDER BY p.created_at DESC, p.id DESC`,
    [user.id],
  );

  return Response.json({ posts: rows });
});