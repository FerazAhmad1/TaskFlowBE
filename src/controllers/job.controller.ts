import type { Request, Response, NextFunction } from "express";
import EmailJobService from "../services/email-job.service.js";

const emailJobService = new EmailJobService();

export const getJob = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const job = await emailJobService.getById(req.user!, req.params.id as string);
    res.status(200).json(job);
  } catch (error) {
    next(error);
  }
};
