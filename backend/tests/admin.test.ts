import { describe, expect, it } from "vitest";
import { pool } from "@/db";
import { GET as analytics } from "@/app/api/admin/analytics/route";
import { signToken } from "@/lib/jwt";
import { middleware } from "@/middleware";
import { authedGet } from "./helpers";

const PATH = "/api/admin/analytics";

async function addUser(username: string, role: "admin" | "member" = "member") {
  const { rows } = await pool.query(
    "INSERT INTO users (username, password_hash, role) VALUES ($1, 'x', $2) RETURNING id, username, role",
    [username, role],
  );
  const user = rows[0];
  return { ...user, token: await signToken(user) };
}

describe("admin analytics", () => {
  it("gives an admin app-wide totals", async () => {
    const leo = await addUser("admin_leo", "admin");
    const reda = await addUser("reda");
    const nick = await addUser("nick");

    const { rows: m } = await pool.query(
      "INSERT INTO missions (owner_id, title) VALUES ($1, 'Capstone'), ($2, 'Side quest') RETURNING id",
      [reda.id, nick.id],
    );
    await pool.query(
      `INSERT INTO tasks (mission_id, title, status) VALUES
         ($1, 'Plan', 'DONE'), ($1, 'Build', 'IN_PROGRESS'), ($1, 'Ship', 'TODO'), ($2, 'Start', 'TODO')`,
      [m[0].id, m[1].id],
    );
    await pool.query("INSERT INTO mission_members (mission_id, user_id) VALUES ($1, $2)", [m[0].id, nick.id]);
    await pool.query(
      "INSERT INTO friendships (requester_id, addressee_id, status) VALUES ($1, $2, 'accepted'), ($3, $2, 'pending')",
      [reda.id, nick.id, leo.id],
    );
    await pool.query(
      "INSERT INTO posts (author_id, kind, body) VALUES ($1, 'update', 'Hello'), ($1, 'milestone', 'Completed mission: Capstone')",
      [reda.id],
    );

    const res = await analytics(authedGet(PATH, leo.token));
    expect(res.status).toBe(200);
    const today = new Date().toISOString().slice(0, 10);
    expect(await res.json()).toEqual({
      users: { total: 3, admins: 1, members: 2, newLast7Days: 3 },
      missions: { total: 2, shared: 1 },
      tasks: { total: 4, counts: { TODO: 2, IN_PROGRESS: 1, DONE: 1 } },
      social: { friendships: 1, pendingRequests: 1, posts: 2, milestones: 1, postsLast7Days: 2 },
      completions: [{ day: today, completed: 1 }],
    });
  });

  it("keeps old completions in the totals but out of the 30-day list", async () => {
    const leo = await addUser("admin_leo", "admin");
    const { rows: m } = await pool.query(
      "INSERT INTO missions (owner_id, title) VALUES ($1, 'Old mission') RETURNING id",
      [leo.id],
    );
    await pool.query("INSERT INTO tasks (mission_id, title, status) VALUES ($1, 'Done long ago', 'DONE')", [m[0].id]);
    await pool.query("UPDATE task_completions SET completed_at = now() - interval '45 days'");

    const body = await (await analytics(authedGet(PATH, leo.token))).json();
    expect(body.tasks.counts.DONE).toBe(1);
    expect(body.completions).toEqual([]);
  });

  it("refuses a member with 403", async () => {
    const nick = await addUser("nick");
    const res = await analytics(authedGet(PATH, nick.token));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Admins only" });
  });

  it("needs a token", async () => {
    expect((await middleware(authedGet(PATH))).status).toBe(401);
    expect((await analytics(authedGet(PATH))).status).toBe(401);
  });
});
