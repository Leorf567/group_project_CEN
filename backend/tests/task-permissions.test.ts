import { describe, expect, it } from "vitest";
import { pool } from "@/db";
import { PATCH as updateTask } from "@/app/api/tasks/[id]/route";
import { GET as listTasks, POST as createTask } from "@/app/api/tasks/route";
import { signToken } from "@/lib/jwt";
import { authedGet, jsonRequest } from "./helpers";

async function addUser(username: string) {
  const { rows } = await pool.query(
    "INSERT INTO users (username, password_hash) VALUES ($1, 'x') RETURNING id, username, role",
    [username],
  );
  const user = rows[0];
  return { ...user, token: await signToken(user) };
}

const params = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });

// owner leo, viewer nick, and sam who isn't on the mission
async function setUp() {
  const leo = await addUser("leo");
  const nick = await addUser("nick");
  const sam = await addUser("sam");
  const { rows: m } = await pool.query(
    "INSERT INTO missions (owner_id, title) VALUES ($1, 'Capstone') RETURNING id",
    [leo.id],
  );
  const missionId: number = m[0].id;
  const { rows: t } = await pool.query(
    "INSERT INTO tasks (mission_id, title) VALUES ($1, 'Implement Next.js Routing') RETURNING id",
    [missionId],
  );
  await pool.query("INSERT INTO mission_members (mission_id, user_id, role) VALUES ($1, $2, 'viewer')", [
    missionId,
    nick.id,
  ]);
  return { leo, nick, sam, missionId, taskId: t[0].id as number };
}

const move = (user: { token: string }, taskId: number, status: string) =>
  updateTask(jsonRequest(`/api/tasks/${taskId}`, { status }, user.token, "PATCH"), params(taskId));

describe("task routes", () => {
  it("refuse someone without access with 403 and change nothing", async () => {
    const { nick, sam, missionId, taskId } = await setUp();

    expect((await listTasks(authedGet(`/api/tasks?missionId=${missionId}`, sam.token))).status).toBe(403);
    const sneaky = await createTask(jsonRequest("/api/tasks", { missionId, title: "Sneaky task" }, sam.token));
    expect(sneaky.status).toBe(403);
    expect((await move(sam, taskId, "DONE")).status).toBe(403);
    // a viewer can look at the board but not move cards
    expect((await move(nick, taskId, "DONE")).status).toBe(403);

    const { rows } = await pool.query("SELECT title, status FROM tasks ORDER BY id");
    expect(rows).toEqual([{ title: "Implement Next.js Routing", status: "TODO" }]);
    const posts = await pool.query("SELECT count(*)::int AS n FROM posts");
    expect(posts.rows[0].n).toBe(0);
  });

  it("still let the owner create, update and move tasks", async () => {
    const { leo, nick, missionId, taskId } = await setUp();

    const created = await createTask(jsonRequest("/api/tasks", { missionId, title: "Write slides" }, leo.token));
    expect(created.status).toBe(201);

    const moved = await move(leo, taskId, "IN_PROGRESS");
    expect(moved.status).toBe(200);
    expect((await moved.json()).task.status).toBe("IN_PROGRESS");

    const renamed = await updateTask(
      jsonRequest(`/api/tasks/${taskId}`, { title: "Routing done right" }, leo.token, "PATCH"),
      params(taskId),
    );
    expect(renamed.status).toBe(200);

    // the viewer sees both tasks with the owner's changes
    const seen = await (await listTasks(authedGet(`/api/tasks?missionId=${missionId}`, nick.token))).json();
    expect(seen.tasks.map((t: { title: string; status: string }) => [t.title, t.status])).toEqual([
      ["Routing done right", "IN_PROGRESS"],
      ["Write slides", "TODO"],
    ]);
  });
});
