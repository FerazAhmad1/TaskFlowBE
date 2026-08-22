import type { Request, Response, NextFunction } from "express";
import ProjectService from "../services/project.service.js";
import type { ListProjectsQuery } from "../schemas/project.schema.js";

const projectService = new ProjectService();

export const createProject = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const project = await projectService.create(req.user!, req.body);
    res.status(201).json(project);
  } catch (error) {
    next(error);
  }
};

export const listProjects = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const query = req.validated as ListProjectsQuery;
    const result = await projectService.list(req.user!, query);
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const getProject = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const project = await projectService.getById(req.user!, req.params.id as string);
    res.status(200).json(project);
  } catch (error) {
    next(error);
  }
};

export const updateProject = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const project = await projectService.update(req.user!, req.params.id as string, req.body);
    res.status(200).json(project);
  } catch (error) {
    next(error);
  }
};

export const deleteProject = async (req: Request, res: Response, next: NextFunction) => {
  try {
    await projectService.remove(req.user!, req.params.id as string);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
};
