import { pool } from "@/db";
import { requireUser } from "@/lib/auth";
import { HttpError, handle, readJson } from "@/lib/http";
import { friendAction } from "@/lib/social";
import { id, type RouteContext } from "@/lib/work";

// PATCH /api/friends/:id with {"action":"accept"}, only the person who received the request can accept
export const PATCH = handle(async (req: Request, context: RouteContext) => {
  const { user } = await requireUser(req);
  const friendshipId = id.parse(Number((await context.params).id));
  friendAction.parse(await readJson(req));

  const { rows } = await pool.query(
    `UPDATE friendships SET status = 'accepted', accepted_at = now()
     WHERE id = $1 AND addressee_id = $2 AND status = 'pending'
     RETURNING id, status`,
    [friendshipId, user.id],
  );
  if (!rows[0]) throw new HttpError(404, "Friend request not found");
  return Response.json({ friendship: rows[0] });
});

// DELETE /api/friends/:id declines or cancels a request, or removes a friend
export const DELETE = handle(async (req: Request, context: RouteContext) => {
  const { user } = await requireUser(req);
  const friendshipId = id.parse(Number((await context.params).id));

  const { rowCount } = await pool.query(
    "DELETE FROM friendships WHERE id = $1 AND $2 IN (requester_id, addressee_id)",
    [friendshipId, user.id],
  );
  if (!rowCount) throw new HttpError(404, "Friend request not found");
  return Response.json({ ok: true });
});
