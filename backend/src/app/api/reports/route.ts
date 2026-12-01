import { handle } from "@/lib/http";
import { getProgress } from "@/lib/progress";

// GET /api/reports exports the caller's progress, or one mission with ?missionId=...
export const GET = handle(async (req: Request) => {
  const { scope, counts, completions } = await getProgress(req);

  const rows = [
    ["metric", "status_or_utc_date", "count"],
    ...Object.entries(counts).map(([status, count]) => [
      "current_tasks", status, count,
    ]),
    ...completions.map(({ day, completed }) => [
      "first_completions", day, completed,
    ]),
  ];

  // these cells contain only fixed labels, UTC dates, and numbers
  const csv = rows.map(row => row.join(",")).join("\r\n") + "\r\n";
  const name = scope.missionId !== undefined
    ? `mission-${scope.missionId}`
    : `user-${scope.userId}`;

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}-progress.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
});