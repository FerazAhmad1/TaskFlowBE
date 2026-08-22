import type { Project, Task } from "../generated/prisma/client.js";

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        name: string;
        email: string;
        organizationId?: string;
        organizations: string[];
      };
      validated?: unknown;
      project?: Project;
      task?: Task;
    }
  }
}

export {};
