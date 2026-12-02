import { getAdminAnalytics } from "@/lib/analytics";
import { requireAdmin } from "@/lib/auth";
import { handle } from "@/lib/http";

// GET /api/admin/analytics returns app-wide totals; members get 403
export const GET = handle(async (req: Request) => {
  await requireAdmin(req);
  return Response.json(await getAdminAnalytics(), {
    headers: { "Cache-Control": "private, no-store" },
  });
});
