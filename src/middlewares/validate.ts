import type { Request, Response, NextFunction } from "express";
import { ZodType } from "zod";

const validate =
  (schema: ZodType, source: "body" | "query" = "body") =>
  (req: Request, res: Response, next: NextFunction) => {
    const data = source === "query" ? req.query : req.body;
    const result = schema.safeParse(data);

    if (!result.success) {
      return res.status(400).json({
        message: "Validation failed",
        errors: result.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    if (source === "query") {
      req.validated = result.data;
    } else {
      req.body = result.data;
    }
    next();
  };

export default validate;
