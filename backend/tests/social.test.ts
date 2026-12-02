import { describe, expect, it } from "vitest";
import { pool } from "@/db";
import { GET as feed } from "@/app/api/feed/route";
import { GET as listFriends, POST as addFriend } from "@/app/api/friends/route";
import { DELETE as removeFriend, PATCH as answerFriend } from "@/app/api/friends/[id]/route";
import { POST as createPost } from "@/app/api/posts/route";
import { GET as searchUsers } from "@/app/api/users/route";
import { signToken } from "@/lib/jwt";
import { middleware } from "@/middleware";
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

async function request(from: { token: string }, to: string) {
  const res = await addFriend(jsonRequest("/api/friends", { username: to }, from.token));
  return { status: res.status, body: await res.json() };
}

async function befriend(a: { token: string }, b: { token: string; username: string }) {
  const sent = await request(a, b.username);
  await answerFriend(
    jsonRequest(`/api/friends/${sent.body.friendship.id}`, { action: "accept" }, b.token, "PATCH"),
    params(sent.body.friendship.id),
  );
}

async function post(user: { token: string }, body: unknown) {
  const res = await createPost(jsonRequest("/api/posts", { body }, user.token));
  return { status: res.status, body: await res.json() };
}

async function feedFor(user: { token: string }) {
  const res = await feed(authedGet("/api/feed", user.token));
  return (await res.json()).posts as { authorUsername: string; body: string; kind: string }[];
}

describe("friends", () => {
  it("sends, accepts and lists a friend request", async () => {
    const reda = await addUser("reda");
    const nick = await addUser("nick");

    const sent = await request(reda, "NICK");
    expect(sent.status).toBe(201);
    expect(sent.body.friendship).toMatchObject({ status: "pending", user: { username: "nick" } });

    const nickSees = await (await listFriends(authedGet("/api/friends", nick.token))).json();
    expect(nickSees.incoming).toHaveLength(1);
    expect(nickSees.incoming[0].user.username).toBe("reda");
    expect(nickSees.friends).toHaveLength(0);

    // only the person who received it can accept
    const wrong = await answerFriend(
      jsonRequest(`/api/friends/${sent.body.friendship.id}`, { action: "accept" }, reda.token, "PATCH"),
      params(sent.body.friendship.id),
    );
    expect(wrong.status).toBe(404);

    const ok = await answerFriend(
      jsonRequest(`/api/friends/${sent.body.friendship.id}`, { action: "accept" }, nick.token, "PATCH"),
      params(sent.body.friendship.id),
    );
    expect(ok.status).toBe(200);

    const redaSees = await (await listFriends(authedGet("/api/friends", reda.token))).json();
    expect(redaSees.friends.map((f: { user: { username: string } }) => f.user.username)).toEqual(["nick"]);
    expect(redaSees.outgoing).toHaveLength(0);
  });

  it("rejects duplicates, yourself and unknown usernames", async () => {
    const reda = await addUser("reda");
    await addUser("nick");

    expect((await request(reda, "nick")).status).toBe(201);
    expect(await request(reda, "nick")).toEqual({ status: 409, body: { error: "Friend request already sent" } });
    expect((await request(reda, "reda")).status).toBe(400);
    expect((await request(reda, "ghost")).status).toBe(404);
    expect((await request(reda, "  ")).status).toBe(400);

    const { rows } = await pool.query("SELECT count(*)::int AS n FROM friendships");
    expect(rows[0].n).toBe(1);
  });

  it("accepts automatically when the other person already asked", async () => {
    const reda = await addUser("reda");
    const nick = await addUser("nick");
    await request(reda, "nick");

    const back = await request(nick, "reda");
    expect(back.status).toBe(200);
    expect(back.body.friendship.status).toBe("accepted");
  });

  it("declining deletes the request and either side can unfriend", async () => {
    const reda = await addUser("reda");
    const nick = await addUser("nick");
    const sam = await addUser("sam");

    const sent = await request(reda, "nick");
    const declined = await removeFriend(
      jsonRequest(`/api/friends/${sent.body.friendship.id}`, undefined, nick.token, "DELETE"),
      params(sent.body.friendship.id),
    );
    expect(declined.status).toBe(200);

    await befriend(reda, nick);
    const { rows } = await pool.query("SELECT id FROM friendships");
    // someone outside the friendship can't remove it
    const outsider = await removeFriend(
      jsonRequest(`/api/friends/${rows[0].id}`, undefined, sam.token, "DELETE"),
      params(rows[0].id),
    );
    expect(outsider.status).toBe(404);

    await removeFriend(jsonRequest(`/api/friends/${rows[0].id}`, undefined, reda.token, "DELETE"), params(rows[0].id));
    const after = await pool.query("SELECT count(*)::int AS n FROM friendships");
    expect(after.rows[0].n).toBe(0);
  });

  it("searches users by username and shows the friend state", async () => {
    const reda = await addUser("reda");
    const zebo = await addUser("zebo_dev");
    await addUser("zebra");
    await addUser("zeboXdev");
    await befriend(reda, zebo);

    const res = await searchUsers(authedGet("/api/users?q=zebo_", reda.token));
    const { users } = await res.json();
    // "_" is a literal underscore, not a wildcard, so zeboXdev doesn't match
    expect(users).toEqual([
      expect.objectContaining({ username: "zebo_dev", friendState: "friends" }),
    ]);

    const self = await (await searchUsers(authedGet("/api/users?q=reda", reda.token))).json();
    expect(self.users).toEqual([]);
  });
});

describe("feed", () => {
  it("TC-SOC-001: posting a text update puts it at the top of the feed", async () => {
    const reda = await addUser("reda");
    await post(reda, "Older update");

    const created = await post(reda, "  Finished the Kanban board!  ");
    expect(created.status).toBe(201);
    expect(created.body.post).toMatchObject({
      authorUsername: "reda",
      kind: "update",
      body: "Finished the Kanban board!",
    });

    const posts = await feedFor(reda);
    expect(posts[0].body).toBe("Finished the Kanban board!");
    expect(posts).toHaveLength(2);

    // postcondition: the row is saved with the trimmed text
    const { rows } = await pool.query("SELECT author_id, kind, body FROM posts ORDER BY id DESC LIMIT 1");
    expect(rows[0]).toEqual({ author_id: reda.id, kind: "update", body: "Finished the Kanban board!" });
  });

  it("rejects empty and too-long posts", async () => {
    const reda = await addUser("reda");
    expect(await post(reda, "   ")).toEqual({ status: 400, body: { error: "Post can't be empty" } });
    expect((await post(reda, "x".repeat(501))).status).toBe(400);
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM posts");
    expect(rows[0].n).toBe(0);
  });

  it("shows only the user's and accepted friends' posts", async () => {
    const reda = await addUser("reda");
    const nick = await addUser("nick");
    const pending = await addUser("pending_pal");
    const stranger = await addUser("stranger");

    await befriend(reda, nick);
    await request(pending, "reda");

    await post(reda, "from reda");
    await post(nick, "from nick");
    await post(pending, "from pending");
    await post(stranger, "from stranger");

    const bodies = (await feedFor(reda)).map((p) => p.body).sort();
    expect(bodies).toEqual(["from nick", "from reda"]);

    // the stranger only sees their own post
    expect((await feedFor(stranger)).map((p) => p.body)).toEqual(["from stranger"]);
  });

  it("needs a token on every new route", async () => {
    for (const path of ["/api/friends", "/api/friends/1", "/api/users", "/api/posts", "/api/feed"]) {
      const res = await middleware(authedGet(path));
      expect(res.status).toBe(401);
    }
  });
});

it("shows one named milestone to accepted friends after concurrent completions and a retry", async () => {
  const { PATCH: updateTask } = await import("@/app/api/tasks/[id]/route");
  const owner = await addUser("mission_owner");
  const viewer = await addUser("mission_viewer");
  const mission = await pool.query(
    "INSERT INTO missions(owner_id,title) VALUES ($1,'Integration demo') RETURNING id", [owner.id],
  );
  const tasks = await pool.query(
    "INSERT INTO tasks(mission_id,title) VALUES ($1,'Draft'),($1,'Review') RETURNING id",
    [mission.rows[0].id],
  );
  const finish = (id: number) => updateTask(
    jsonRequest(`/api/tasks/${id}`, { status: "DONE" }, owner.token, "PATCH"), params(id),
  );
  const updates = await Promise.all(tasks.rows.map(task => finish(task.id)));
  expect(updates.map(res => res.status)).toEqual([200, 200]);
  expect((await finish(tasks.rows[0].id)).status).toBe(200);
  expect(await feedFor(viewer)).toEqual([]);
  const sent = await request(viewer, owner.username);
  expect(await feedFor(viewer)).toEqual([]);
  const accepted = await answerFriend(
    jsonRequest(`/api/friends/${sent.body.friendship.id}`, { action: "accept" }, owner.token, "PATCH"),
    params(sent.body.friendship.id),
  );
  expect(accepted.status).toBe(200);
  expect(await feedFor(viewer)).toEqual([expect.objectContaining({
    kind: "milestone", authorUsername: owner.username, body: "Completed mission: Integration demo",
  })]);
});
