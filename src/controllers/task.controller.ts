import type { Request, Response, NextFunction } from "express";
import TaskService from "../services/task.service.js";
import type { ListTasksQuery } from "../schemas/task.schema.js";

const taskService = new TaskService();

export const createTask = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const task = await taskService.create(req.user!, req.project!, req.body);
    res.status(201).json(task);
  } catch (error) {
    next(error);
  }
};

export const listTasks = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const query = req.validated as ListTasksQuery;
    const result = await taskService.list(req.user!, query);
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const getTask = async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.status(200).json(req.task!);
  } catch (error) {
    next(error);
  }
};

export const updateTask = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const task = await taskService.update(req.user!, req.task!, req.body);
    res.status(200).json(task);
  } catch (error) {
    next(error);
  }
};

export const deleteTask = async (req: Request, res: Response, next: NextFunction) => {
  try {
    await taskService.remove(req.user!, req.task!);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
};
