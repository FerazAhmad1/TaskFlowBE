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

export const updateTaskDetails = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const task = await taskService.updateDetails(req.user!, req.task!, req.body);
    res.status(200).json(task);
  } catch (error) {
    next(error);
  }
};

export const updateTaskStatus = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const task = await taskService.updateStatus(req.user!, req.task!, req.body);
    res.status(200).json(task);
  } catch (error) {
    next(error);
  }
};

export const assignTask = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const task = await taskService.assign(req.user!, req.task!, req.body.assigneeId);
    res.status(200).json(task);
  } catch (error) {
    next(error);
  }
};

export const reassignTaskReporter = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const task = await taskService.reassignReporter(req.user!, req.task!, req.body.reporterId);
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
