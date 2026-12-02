import { eq } from "drizzle-orm";
import { db } from "@/db";
import { missions } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { handle, HttpError } from "@/lib/http";
import { requireMissionAccess } from "@/lib/permissions";
import { fields, id, type RouteContext } from "@/lib/work";

// the owner can update the title, the description, or both
const missionChanges = fields.partial().refine(
  changes => Object.keys(changes).length > 0,
  "Provide at least one change",
);

export const PATCH = handle(async (req: Request, context: RouteContext) => {
  const { user } = await requireUser(req);
  const params = await context.params;
  const missionId = id.parse(Number(params.id));

  // editors can change tasks, but managing the mission requires the owner
  await requireMissionAccess(user, missionId, "manage");
  const changes = missionChanges.parse(await req.json());

  const [mission] = await db.update(missions)
    .set(changes)
    .where(eq(missions.id, missionId))
    .returning();

  if (!mission) throw new HttpError(404, "Mission not found");
  return Response.json({ mission });
});