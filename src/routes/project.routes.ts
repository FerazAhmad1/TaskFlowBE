import express from "express";
import authenticate from "../middlewares/authenticate.js";
import validate from "../middlewares/validate.js";
import { createProjectSchema, updateProjectSchema, listProjectsQuerySchema } from "../schemas/project.schema.js";
import {
  createProject,
  listProjects,
  getProject,
  updateProject,
  deleteProject,
} from "../controllers/project.controller.js";

const router = express.Router();

router.use(authenticate);

router.post("/", validate(createProjectSchema), createProject);
router.get("/", validate(listProjectsQuerySchema, "query"), listProjects);
router.get("/:id", getProject);
router.patch("/:id", validate(updateProjectSchema), updateProject);
router.delete("/:id", deleteProject);

export default router;
