import type { Request, Response, NextFunction } from "express";
import AppError from "../errors/app-error.js";

const errorHandler = (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({ message: err.message });
  }

  console.error(err);
  res.status(500).json({ message: "Internal server error" });
};

export default errorHandler;
