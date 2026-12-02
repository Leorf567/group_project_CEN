import { pool } from "@/db";
import { requireUser } from "@/lib/auth";
import { handle } from "@/lib/http";
import { feedAuthorIds } from "@/lib/social";

// GET /api/feed returns the user's own posts and their accepted friends' posts, newest first
export const GET = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  const authors = await feedAuthorIds(user.id);

  const { rows } = await pool.query(
    `SELECT p.id,
            p.author_id AS "authorId",
            u.username AS "authorUsername",
            p.mission_id AS "missionId",
            p.kind,
            p.body,
            p.created_at AS "createdAt"
     FROM posts p
     JOIN users u ON u.id = p.author_id
     WHERE p.author_id = ANY($1::int[])
     ORDER BY p.created_at DESC, p.id DESC
     LIMIT 100`,
    [authors],
  );

  return Response.json({ posts: rows });
});
