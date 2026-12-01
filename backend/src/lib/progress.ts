import { pool } from "@/db";
import { requireUser } from "@/lib/auth";
import { requireMissionAccess } from "@/lib/permissions";
import { id } from "@/lib/work";

export async function getProgress(req: Request) {
  const { user } = await requireUser(req);
  const params = new URL(req.url).searchParams;
  const missionId = params.has("missionId")
    ? id.parse(Number(params.get("missionId")))
    : null;

  // members can see a shared mission only if they have view access
  if (missionId !== null) {
    await requireMissionAccess(user, missionId, "view");
  }

  // without a mission ID, count tasks across the caller's own missions
  const { rows } = await pool.query<{
    total: number;
    TODO: number;
    IN_PROGRESS: number;
    DONE: number;
  }>(
    `SELECT
       count(*)::int AS total,
       (count(*) FILTER (WHERE t.status = 'TODO'))::int AS "TODO",
       (count(*) FILTER (WHERE t.status = 'IN_PROGRESS'))::int AS "IN_PROGRESS",
       (count(*) FILTER (WHERE t.status = 'DONE'))::int AS "DONE"
     FROM tasks t
     JOIN missions m ON m.id = t.mission_id
     WHERE CASE WHEN $1::int IS NULL THEN m.owner_id = $2 ELSE m.id = $1 END`,
    [missionId, user.id],
  );

  const { total, TODO, IN_PROGRESS, DONE } = rows[0];
  return {
    scope: missionId === null ? { userId: user.id } : { missionId },
    total,
    counts: { TODO, IN_PROGRESS, DONE },
  };
}