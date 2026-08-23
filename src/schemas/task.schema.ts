import { z } from "zod";

export const STATUS_VALUES = ["todo", "in_progress", "review", "done"] as const;
const PRIORITY_VALUES = ["low", "medium", "high", "urgent"] as const;

export const createTaskSchema = z.object({
  projectId: z.uuid("Invalid project id"),
  title: z.string().trim().min(1, "Title is required").max(255),
  description: z.string().trim().max(2000).optional(),
  priority: z.enum(PRIORITY_VALUES).optional(),
  dueDate: z.coerce.date().optional(),
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;

export const updateTaskDetailsSchema = z
  .object({
    title: z.string().trim().min(1).max(255).optional(),
    description: z.string().trim().max(2000).optional(),
    priority: z.enum(PRIORITY_VALUES).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });

export type UpdateTaskDetailsInput = z.infer<typeof updateTaskDetailsSchema>;

export const updateTaskStatusSchema = z
  .object({
    status: z.enum(STATUS_VALUES).optional(),
    dueDate: z.coerce.date().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });

export type UpdateTaskStatusInput = z.infer<typeof updateTaskStatusSchema>;

export const assignTaskSchema = z.object({
  assigneeId: z.uuid("Invalid assignee id"),
});

export type AssignTaskInput = z.infer<typeof assignTaskSchema>;

export const reassignReporterSchema = z.object({
  reporterId: z.uuid("Invalid reporter id"),
});

export type ReassignReporterInput = z.infer<typeof reassignReporterSchema>;

export const listTasksQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(40).default(20),
  search: z.string().trim().min(1).optional(),
  includeDeleted: z
    .union([z.literal("true"), z.literal("false")])
    .default("false")
    .transform((value) => value === "true"),
  sortBy: z.enum(["title", "createdAt", "updatedAt", "dueDate", "priority", "status"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
  projectId: z.uuid().optional(),
  status: z.enum(STATUS_VALUES).optional(),
  priority: z.enum(PRIORITY_VALUES).optional(),
  assigneeId: z.uuid().optional(),
  reporterId: z.uuid().optional(),
});

export type ListTasksQuery = z.infer<typeof listTasksQuerySchema>;
