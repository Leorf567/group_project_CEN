import { handle } from "@/lib/http";
import { getProgress } from "@/lib/progress";

// GET /api/progress accepts an optional missionId query parameter
export const GET = handle(async (req: Request) => {
  const progress = await getProgress(req);
  return Response.json(progress);
});