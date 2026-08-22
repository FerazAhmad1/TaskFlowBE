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
    }
  }
}

export {};
