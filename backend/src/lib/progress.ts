import { pool } from "@/db";
import { requireUser } from "@/lib/auth";
import { requireMissionAccess } from "@/lib/permissions";
import { id } from "@/lib/work";

type ProgressRow = {
  total: number;
  TODO: number;
  IN_PROGRESS: number;
  DONE: number;
  completions: { day: string; completed: number }[];
};

export async function getProgress(req: Request) {
  const { user } = await requireUser(req);
  const params = new URL(req.url).searchParams;
  const missionId = params.has("missionId")
    ? id.parse(Number(params.get("missionId")))
    : null;

  if (missionId !== null) {
    await requireMissionAccess(user, missionId, "view");
  }

  // use the same set of tasks for the current counts and the daily history
  const { rows } = await pool.query<ProgressRow>(
    `WITH scoped_tasks AS (
       SELECT t.id, t.status
       FROM tasks t
       JOIN missions m ON m.id = t.mission_id
       WHERE CASE WHEN $1::int IS NULL THEN m.owner_id = $2 ELSE m.id = $1 END
     ),
     daily_completions AS (
       SELECT (c.completed_at AT TIME ZONE 'UTC')::date AS day,
              count(*)::int AS completed
       FROM scoped_tasks t
       JOIN task_completions c ON c.task_id = t.id
       GROUP BY 1
     )
     SELECT count(*)::int AS total,
            (count(*) FILTER (WHERE status = 'TODO'))::int AS "TODO",
            (count(*) FILTER (WHERE status = 'IN_PROGRESS'))::int AS "IN_PROGRESS",
            (count(*) FILTER (WHERE status = 'DONE'))::int AS "DONE",
            (SELECT COALESCE(json_agg(d ORDER BY d.day), '[]'::json)
             FROM daily_completions d) AS completions
     FROM scoped_tasks`,
    [missionId, user.id],
  );

  const { total, TODO, IN_PROGRESS, DONE, completions } = rows[0];

  return {
    scope: missionId === null ? { userId: user.id } : { missionId },
    total,
    counts: { TODO, IN_PROGRESS, DONE },
    completions,
  };
}