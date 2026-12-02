import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { tasks } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { handle, HttpError } from "@/lib/http";
import { requireTaskAccess } from "@/lib/permissions";
import { id, taskChanges, type RouteContext } from "@/lib/work";

export const PATCH = handle(async (req: Request, context: RouteContext) => {
  const { user } = await requireUser(req);
  const params = await context.params;
  const taskId = id.parse(Number(params.id));

  const missionId = await requireTaskAccess(user, taskId, "edit");
  const changes = taskChanges.parse(await req.json());

  const task = await db.transaction(async tx => {
    // check one update at a time so two people can finish tasks together
    await tx.execute(sql`
      SELECT id FROM missions WHERE id = ${missionId} FOR UPDATE
    `);

    const [saved] = await tx.update(tasks)
      .set({ ...changes, updatedAt: new Date() })
      .where(eq(tasks.id, taskId))
      .returning();

    if (!saved) throw new HttpError(404, "Task not found");

    if (changes.status === "DONE") {
      // post under the mission owner's account, including when an editor finishes it
      await tx.execute(sql`
        INSERT INTO posts (author_id, mission_id, kind, body)
        SELECT m.owner_id, m.id, 'milestone', 'Completed mission: ' || m.title
        FROM missions m
        WHERE m.id = ${missionId}
          AND NOT EXISTS (
            SELECT 1 FROM tasks t
            WHERE t.mission_id = m.id AND t.status <> 'DONE'
          )
        ON CONFLICT (mission_id) WHERE kind = 'milestone' DO NOTHING
      `);
    }

    return saved;
  });

  return Response.json({ task });
});