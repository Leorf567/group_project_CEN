import { pool } from "@/db";
import { requireUser } from "@/lib/auth";
import { handle, readJson } from "@/lib/http";
import { newPost } from "@/lib/social";

// POST /api/posts shares a text update with the user's friends
export const POST = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  const { body } = newPost.parse(await readJson(req));

  const { rows } = await pool.query(
    `INSERT INTO posts (author_id, kind, body) VALUES ($1, 'update', $2)
     RETURNING id,
               author_id AS "authorId",
               $3::text AS "authorUsername",
               mission_id AS "missionId",
               kind,
               body,
               created_at AS "createdAt"`,
    [user.id, body, user.username],
  );

  return Response.json({ post: rows[0] }, { status: 201 });
});
