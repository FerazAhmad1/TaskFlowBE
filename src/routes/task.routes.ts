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

router.post("/", validate(createTaskSchema), verifyProjectInActiveOrg, createTask);
router.get("/", validate(listTasksQuerySchema, "query"), listTasks);
router.get("/:id", verifyTaskInActiveOrg, getTask);
router.patch("/:id", validate(updateTaskDetailsSchema), verifyTaskInActiveOrg, updateTaskDetails);
router.patch("/:id/status", validate(updateTaskStatusSchema), verifyTaskInActiveOrg, updateTaskStatus);
router.patch("/:id/assign", validate(assignTaskSchema), verifyTaskInActiveOrg, assignTask);
router.patch("/:id/reporter", validate(reassignReporterSchema), verifyTaskInActiveOrg, reassignTaskReporter);
router.delete("/:id", verifyTaskInActiveOrg, deleteTask);

export default router;
