import express from "express";
import authenticate from "../middlewares/authenticate.js";
import validate from "../middlewares/validate.js";
import { verifyProjectInActiveOrg, verifyTaskInActiveOrg } from "../middlewares/task-authorization.js";
import {
  createTaskSchema,
  updateTaskDetailsSchema,
  updateTaskStatusSchema,
  assignTaskSchema,
  reassignReporterSchema,
  listTasksQuerySchema,
} from "../schemas/task.schema.js";
import {
  createTask,
  listTasks,
  getTask,
  updateTaskDetails,
  updateTaskStatus,
  assignTask,
  reassignTaskReporter,
  deleteTask,
} from "../controllers/task.controller.js";

const router = express.Router();
router.use(authenticate);

/**
 * @openapi
 * /tasks:
 *   post:
 *     summary: Create a task in a project
 *     tags: [Tasks]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [projectId, title]
 *             properties:
 *               projectId: { type: string, format: uuid }
 *               title: { type: string, example: Implement login }
 *               description: { type: string, nullable: true }
 *               priority: { type: string, enum: [low, medium, high, urgent] }
 *               dueDate: { type: string, format: date-time }
 *     responses:
 *       201:
 *         description: Task created
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Task' }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
router.post("/", validate(createTaskSchema), verifyProjectInActiveOrg, createTask);

/**
 * @openapi
 * /tasks:
 *   get:
 *     summary: List tasks in the caller's active organization
 *     tags: [Tasks]
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20, maximum: 40 }
 *       - in: query
 *         name: search
 *         schema: { type: string }
 *       - in: query
 *         name: includeDeleted
 *         schema: { type: string, enum: ['true', 'false'], default: 'false' }
 *       - in: query
 *         name: sortBy
 *         schema: { type: string, enum: [title, createdAt, updatedAt, dueDate, priority, status], default: createdAt }
 *       - in: query
 *         name: sortOrder
 *         schema: { type: string, enum: [asc, desc], default: desc }
 *       - in: query
 *         name: projectId
 *         schema: { type: string, format: uuid, example: 550e8400-e29b-41d4-a716-446655440000 }
 *       - in: query
 *         name: status
 *         schema: { type: string, enum: [todo, in_progress, review, done] }
 *       - in: query
 *         name: priority
 *         schema: { type: string, enum: [low, medium, high, urgent] }
 *       - in: query
 *         name: assigneeId
 *         schema: { type: string, format: uuid, example: 550e8400-e29b-41d4-a716-446655440000 }
 *       - in: query
 *         name: reporterId
 *         schema: { type: string, format: uuid, example: 550e8400-e29b-41d4-a716-446655440000 }
 *     responses:
 *       200:
 *         description: Paginated task list
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/TaskList' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 */
router.get("/", validate(listTasksQuerySchema, "query"), listTasks);

/**
 * @openapi
 * /tasks/{id}:
 *   get:
 *     summary: Get a task by id
 *     tags: [Tasks]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: The task
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Task' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
router.get("/:id", verifyTaskInActiveOrg, getTask);

/**
 * @openapi
 * /tasks/{id}:
 *   patch:
 *     summary: Update task details (reporter or org admin)
 *     tags: [Tasks]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               title: { type: string }
 *               description: { type: string, nullable: true }
 *               priority: { type: string, enum: [low, medium, high, urgent] }
 *     responses:
 *       200:
 *         description: Updated task
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Task' }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
router.patch("/:id", validate(updateTaskDetailsSchema), verifyTaskInActiveOrg, updateTaskDetails);

/**
 * @openapi
 * /tasks/{id}/status:
 *   patch:
 *     summary: Update task status/due date (reporter, org admin, or assignee)
 *     tags: [Tasks]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               status:
 *                 type: string
 *                 enum: [todo, in_progress, review, done]
 *                 example: in_progress
 *                 description: Can only move one step at a time through todo -> in_progress -> review -> done.
 *               dueDate: { type: string, format: date-time }
 *     responses:
 *       200:
 *         description: Updated task
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Task' }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
router.patch("/:id/status", validate(updateTaskStatusSchema), verifyTaskInActiveOrg, updateTaskStatus);

/**
 * @openapi
 * /tasks/{id}/assign:
 *   patch:
 *     summary: Assign a task to an organization member
 *     description: >
 *       Persists the assignment and a durable notification (Transactional
 *       Outbox) atomically, then returns — it does not wait for the email to
 *       be sent. Poll GET /jobs/{notificationJobId} for delivery status.
 *       Repeated identical requests within 5 seconds are rejected with 409 to
 *       avoid duplicate notifications; a real duplicate assignment (outside
 *       that window) is also rejected with a distinct 409.
 *     tags: [Tasks]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [assigneeId]
 *             properties:
 *               assigneeId: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Task assigned; notification durably queued
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/TaskAssignResult' }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409:
 *         description: >
 *           Either a duplicate request within the 5-second dedup window
 *           ("already in progress"), or the user is already assigned to
 *           this task.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ErrorResponse' }
 */
router.patch("/:id/assign", validate(assignTaskSchema), verifyTaskInActiveOrg, assignTask);

/**
 * @openapi
 * /tasks/{id}/reporter:
 *   patch:
 *     summary: Reassign the task's reporter (reporter or org admin)
 *     tags: [Tasks]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [reporterId]
 *             properties:
 *               reporterId: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Updated task
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Task' }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
router.patch("/:id/reporter", validate(reassignReporterSchema), verifyTaskInActiveOrg, reassignTaskReporter);

/**
 * @openapi
 * /tasks/{id}:
 *   delete:
 *     summary: Soft-delete a task (reporter or org admin)
 *     tags: [Tasks]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       204:
 *         description: Deleted, no content
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
router.delete("/:id", verifyTaskInActiveOrg, deleteTask);

export default router;
