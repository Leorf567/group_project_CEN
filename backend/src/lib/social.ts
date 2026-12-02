import { z } from "zod";
import { pool } from "@/db";

export type FriendState = "none" | "friends" | "outgoing" | "incoming";

export const friendRequest = z.object({
  username: z.string({ required_error: "Username is required" }).trim().min(1, "Username is required"),
}).strict();

export const friendAction = z.object({
  action: z.literal("accept", { errorMap: () => ({ message: 'action must be "accept"' }) }),
}).strict();

export const newPost = z.object({
  body: z.string({ required_error: "Post can't be empty" })
    .trim()
    .min(1, "Post can't be empty")
    .max(500, "Posts can be at most 500 characters"),
}).strict();

/** Accepted friend IDs plus the user's own ID, the authors whose posts the user can read. */
export async function feedAuthorIds(userId: number): Promise<number[]> {
  const { rows } = await pool.query<{ id: number }>(
    `SELECT CASE WHEN requester_id = $1 THEN addressee_id ELSE requester_id END AS id
     FROM friendships
     WHERE status = 'accepted' AND $1 IN (requester_id, addressee_id)`,
    [userId],
  );
  return [userId, ...rows.map((r) => r.id)];
}
