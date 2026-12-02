import { db } from "@/db";
import { missions } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { handle } from "@/lib/http";
import { missionsVisibleTo } from "@/lib/permissions";
import { fields } from "@/lib/work";

// GET /api/missions lists the missions the user owns or belongs to
export const GET = handle(async (req: Request) => {
  const { user } = await requireUser(req);

  const rows = await db.select()
    .from(missions)
    .where(missionsVisibleTo(user.id));

  return Response.json({ missions: rows });
});

// POST /api/missions creates a mission with the logged-in user as its owner
export const POST = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  const data = fields.parse(await req.json());

  // use the owner ID from the login session so users can only create missions for themselves
  const [mission] = await db.insert(missions)
    .values({ ...data, ownerId: user.id })
    .returning();

  return Response.json({ mission }, { status: 201 });
});