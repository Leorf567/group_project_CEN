import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tasks } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { handle, HttpError } from "@/lib/http";
import { requireTaskAccess } from "@/lib/permissions";
import { id, taskChanges, type RouteContext } from "@/lib/work";

// PATCH /api/tasks/2 updates task 2 and returns the saved row
export const PATCH = handle(async (req: Request, context: RouteContext) => {
  const { user } = await requireUser(req);
  const params = await context.params;
  const taskId = id.parse(Number(params.id));

  // the mission owner and its editors can change tasks
  await requireTaskAccess(user, taskId, "edit");
  const changes = taskChanges.parse(await req.json());

  // only update the fields sent by the board
  const [task] = await db.update(tasks)
    .set({ ...changes, updatedAt: new Date() })
    .where(eq(tasks.id, taskId))
    .returning();

  if (!task) throw new HttpError(404, "Task not found");
  return Response.json({ task });
});