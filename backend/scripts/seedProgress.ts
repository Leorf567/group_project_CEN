import type { Client } from "pg";

const demoMissions = [
  { owner: "nick", title: "Demo: Prepare the sprint presentation" },
  { owner: "nick", title: "Demo: Test the mission API" },
  { owner: "admin_reda", title: "Demo: Build the dashboard" },
  { owner: "admin_reda", title: "Demo: Review the Kanban board" },
  { owner: "admin_leo", title: "Demo: Verify database migrations" },
  { owner: "admin_leo", title: "Demo: Review mission permissions" },
];

export async function seedProgress(client: Client) {
  await client.query("BEGIN");

  try {
    // only one copy of this seed should run at a time
    await client.query("SELECT pg_advisory_xact_lock(6006)");

    // remember which demo missions were created, even if someone renames one
    await client.query(`
      CREATE TABLE IF NOT EXISTS demo_seed_missions (
        seed_key TEXT PRIMARY KEY,
        mission_id INTEGER NOT NULL UNIQUE REFERENCES missions(id) ON DELETE CASCADE
      )
    `);

    let added = 0;

    for (const demo of demoMissions) {
      const seedKey = `${demo.owner}/${demo.title}`;
      const existing = await client.query(
        "SELECT mission_id FROM demo_seed_missions WHERE seed_key = $1",
        [seedKey],
      );
      if (existing.rows.length > 0) continue;

      const owner = await client.query(
        "SELECT id FROM users WHERE lower(username) = lower($1)",
        [demo.owner],
      );
      if (owner.rows.length !== 1) {
        throw new Error(`Demo account missing: ${demo.owner}`);
      }

      const mission = await client.query(
        "INSERT INTO missions (owner_id, title) VALUES ($1, $2) RETURNING id",
        [owner.rows[0].id, demo.title],
      );
      const missionId = mission.rows[0].id;

      // each mission starts with 10 TODO, 5 IN_PROGRESS and 5 DONE tasks
      // stagger the dates so the dashboard has several days of activity
      await client.query(
        `INSERT INTO tasks
           (mission_id, title, status, position, created_at, updated_at)
         SELECT $1, $2::text || ' — task ' || n,
                (CASE WHEN n <= 10 THEN 'TODO'
                      WHEN n <= 15 THEN 'IN_PROGRESS'
                      ELSE 'DONE' END)::task_status,
                n - 1,
                CURRENT_DATE - INTERVAL '21 days',
                CURRENT_DATE - (20 - n) * INTERVAL '1 day'
         FROM generate_series(1, 20) AS series(n)`,
        [missionId, demo.title],
      );

      await client.query(
        "INSERT INTO demo_seed_missions (seed_key, mission_id) VALUES ($1, $2)",
        [seedKey, missionId],
      );
      added++;
    }

    await client.query("COMMIT");
    console.log(`Progress demo: added ${added} missions and ${added * 20} tasks.`);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}