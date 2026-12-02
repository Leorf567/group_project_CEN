import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tasks } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { handle } from "@/lib/http";
import { requireMissionAccess } from "@/lib/permissions";
import { id, newTask } from "@/lib/work";

// the board uses GET to load one mission's tasks
export const GET = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  const missionId = id.parse(Number(new URL(req.url).searchParams.get("missionId")));
  await requireMissionAccess(user, missionId, "view");

  // use the task ID to keep the order consistent when two positions match
  const rows = await db.select()
    .from(tasks)
    .where(eq(tasks.missionId, missionId))
    .orderBy(tasks.position, tasks.id);

  return Response.json({ tasks: rows });
});

// POST /api/tasks creates a task for someone who can edit the mission
export const POST = handle(async (req: Request) => {
  const { user } = await requireUser(req);

  // work.ts checks the title before anything gets saved
  const data = newTask.parse(await req.json());
  await requireMissionAccess(user, data.missionId, "edit");

  // returning() gives us the saved task including the ID the database assigned
  const [task] = await db.insert(tasks).values(data).returning();
  return Response.json({ task }, { status: 201 });
});