import express from "express";
import authenticate from "../middlewares/authenticate.js";
import validate from "../middlewares/validate.js";
import { verifyProjectInActiveOrg, verifyTaskInActiveOrg } from "../middlewares/task-authorization.js";
import { createTaskSchema, updateTaskSchema, listTasksQuerySchema } from "../schemas/task.schema.js";
import { createTask, listTasks, getTask, updateTask, deleteTask } from "../controllers/task.controller.js";

const router = express.Router();
router.use(authenticate);

router.post("/", validate(createTaskSchema), verifyProjectInActiveOrg, createTask);
router.get("/", validate(listTasksQuerySchema, "query"), listTasks);
router.get("/:id", verifyTaskInActiveOrg, getTask);
router.patch("/:id", validate(updateTaskSchema), verifyTaskInActiveOrg, updateTask);
router.delete("/:id", verifyTaskInActiveOrg, deleteTask);

export default router;
