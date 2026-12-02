import { z } from "zod";

// mission and task IDs have to fit in a PostgreSQL integer
export const id = z.number().int().positive().max(2147483647);

// missions and tasks share these fields and a title with only spaces counts as empty
export const fields = z.object({
  title: z.string({ required_error: "Title is required" })
    .trim()
    .min(1, "Title is required")
    .max(120),
  description: z.string().nullable().optional(),
}).strict();

// every new task belongs to a mission and starts in TODO
export const newTask = fields.extend({
  missionId: id,
  status: z.literal("TODO").default("TODO"),
});

// a task update can change just one field like status when someone moves a card
export const taskChanges = fields.partial().extend({
  status: z.enum(["TODO", "IN_PROGRESS", "DONE"]).optional(),
}).refine(
  // an empty update has nothing to save
  value => Object.keys(value).length > 0,
  "Provide at least one change",
);

// routes like /api/tasks/12 get "12" from the URL after awaiting params
export type RouteContext = { params: Promise<{ id: string }> };