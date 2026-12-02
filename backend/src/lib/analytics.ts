import { pool } from "@/db";

type TotalsRow = {
  users: number;
  admins: number;
  newUsers: number;
  missions: number;
  sharedMissions: number;
  tasks: number;
  TODO: number;
  IN_PROGRESS: number;
  DONE: number;
  friendships: number;
  pendingRequests: number;
  posts: number;
  milestones: number;
  recentPosts: number;
};

type CompletionRow = { day: string; completed: number };

/**
 * App-wide numbers for the admin analytics view. Only counts, never titles or
 * post text. Dates are UTC days, the same as /api/progress.
 */
export async function getAdminAnalytics() {
  const totals = await pool.query<TotalsRow>(
    `SELECT
       (SELECT count(*) FROM users)::int AS users,
       (SELECT count(*) FROM users WHERE role = 'admin')::int AS admins,
       (SELECT count(*) FROM users WHERE created_at >= now() - interval '7 days')::int AS "newUsers",
       (SELECT count(*) FROM missions)::int AS missions,
       (SELECT count(DISTINCT mission_id) FROM mission_members)::int AS "sharedMissions",
       (SELECT count(*) FROM tasks)::int AS tasks,
       (SELECT count(*) FROM tasks WHERE status = 'TODO')::int AS "TODO",
       (SELECT count(*) FROM tasks WHERE status = 'IN_PROGRESS')::int AS "IN_PROGRESS",
       (SELECT count(*) FROM tasks WHERE status = 'DONE')::int AS "DONE",
       (SELECT count(*) FROM friendships WHERE status = 'accepted')::int AS friendships,
       (SELECT count(*) FROM friendships WHERE status = 'pending')::int AS "pendingRequests",
       (SELECT count(*) FROM posts)::int AS posts,
       (SELECT count(*) FROM posts WHERE kind = 'milestone')::int AS milestones,
       (SELECT count(*) FROM posts WHERE created_at >= now() - interval '7 days')::int AS "recentPosts"`,
  );

  // first completions per UTC day from the same table the dashboard uses, last 30 days
  const completions = await pool.query<CompletionRow>(
    `SELECT to_char((completed_at AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD') AS day,
            count(*)::int AS completed
     FROM task_completions
     WHERE (completed_at AT TIME ZONE 'UTC')::date > (now() AT TIME ZONE 'UTC')::date - 30
     GROUP BY 1
     ORDER BY 1`,
  );

  const t = totals.rows[0];
  return {
    users: { total: t.users, admins: t.admins, members: t.users - t.admins, newLast7Days: t.newUsers },
    missions: { total: t.missions, shared: t.sharedMissions },
    tasks: { total: t.tasks, counts: { TODO: t.TODO, IN_PROGRESS: t.IN_PROGRESS, DONE: t.DONE } },
    social: {
      friendships: t.friendships,
      pendingRequests: t.pendingRequests,
      posts: t.posts,
      milestones: t.milestones,
      postsLast7Days: t.recentPosts,
    },
    completions: completions.rows,
  };
}
