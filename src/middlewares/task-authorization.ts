import type { Request, Response, NextFunction } from "express";
import AppError from "../errors/app-error.js";
import ProjectRepository from "../repositories/project.repository.js";
import TaskRepository from "../repositories/task.repository.js";

const projectRepository = new ProjectRepository();
const taskRepository = new TaskRepository();

function requireActiveOrg(req: Request): string {
  if (!req.user?.organizationId) {
    throw new AppError(403, "No active organization on this session. Please log in again.");
  }
  return req.user.organizationId;
}

export const verifyProjectInActiveOrg = async (req: Request, _res: Response, next: NextFunction) => {
  try {
    const organizationId = requireActiveOrg(req);
    const project = await projectRepository.findById(req.body.projectId);
    if (!project) {
      throw new AppError(404, "Project not found");
    }
    if (project.organizationId !== organizationId) {
      throw new AppError(
        403,
        "Project does not belong to your current active organization. Please switch the organization first.",
      );
    }
    req.project = project;
    next();
  } catch (error) {
    next(error);
  }
};

export const verifyTaskInActiveOrg = async (req: Request, _res: Response, next: NextFunction) => {
  try {
    const organizationId = requireActiveOrg(req);
    const task = await taskRepository.findById(req.params.id as string);
    if (!task || task.deletedAt) {
      throw new AppError(404, "Task not found");
    }
    if (task.organizationId !== organizationId) {
      throw new AppError(
        403,
        "Task does not belong to your current active organization. Please switch the organization first.",
      );
    }
    req.task = task;
    next();
  } catch (error) {
    next(error);
  }
};
