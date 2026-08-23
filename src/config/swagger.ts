import path from "node:path";
import swaggerJsdoc from "swagger-jsdoc";

// Route files carry the actual @openapi JSDoc blocks. swagger-jsdoc reads
// the raw source at runtime, so the glob must point at .ts files in dev
// (tsx) and at the compiled .js files once built into dist/ — TS keeps
// comments by default (removeComments is not set), so the same JSDoc blocks
// survive compilation.
const routesGlob = __filename.endsWith(".ts")
  ? path.join(__dirname, "../routes/*.ts")
  : path.join(__dirname, "../routes/*.js");

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: "3.0.3",
    info: {
      title: "TaskFlow API",
      version: "1.0.0",
      description:
        "TaskFlow backend: organizations, projects, tasks, task assignment with " +
        "asynchronous email notifications (Transactional Outbox + BullMQ + Redis), " +
        "and background job status. See docs/background-jobs.md for the " +
        "notification architecture.",
    },
    servers: [{ url: "http://localhost:3000/api/v1", description: "Local" }],
    security: [{ bearerAuth: [] }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
        },
      },
      schemas: {
        ErrorResponse: {
          type: "object",
          properties: {
            message: { type: "string" },
          },
          required: ["message"],
        },
        ValidationErrorResponse: {
          type: "object",
          properties: {
            message: { type: "string", example: "Validation failed" },
            errors: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  path: { type: "string" },
                  message: { type: "string" },
                },
              },
            },
          },
        },
        RegisteredUser: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            name: { type: "string" },
            email: { type: "string", format: "email" },
            logoutTimestamp: { type: "string", format: "date-time", nullable: true },
            createdAt: { type: "string", format: "date-time" },
            updatedAt: { type: "string", format: "date-time" },
          },
        },
        AuthUser: {
          allOf: [
            { $ref: "#/components/schemas/RegisteredUser" },
            {
              type: "object",
              properties: {
                lastPasswordChangeAt: { type: "string", format: "date-time", nullable: true },
              },
            },
          ],
        },
        AuthTokens: {
          type: "object",
          properties: {
            accessToken: { type: "string" },
            refreshToken: { type: "string" },
          },
        },
        RegisterResponse: {
          allOf: [
            { $ref: "#/components/schemas/AuthTokens" },
            {
              type: "object",
              properties: { user: { $ref: "#/components/schemas/RegisteredUser" } },
            },
          ],
        },
        LoginResponse: {
          allOf: [
            { $ref: "#/components/schemas/AuthTokens" },
            {
              type: "object",
              properties: { user: { $ref: "#/components/schemas/AuthUser" } },
            },
          ],
        },
        Project: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            organizationId: { type: "string", format: "uuid" },
            name: { type: "string" },
            description: { type: "string", nullable: true },
            createdAt: { type: "string", format: "date-time" },
            updatedAt: { type: "string", format: "date-time" },
            deletedAt: { type: "string", format: "date-time", nullable: true },
          },
        },
        ProjectList: {
          type: "object",
          properties: {
            data: { type: "array", items: { $ref: "#/components/schemas/Project" } },
            total: { type: "integer" },
            page: { type: "integer" },
            limit: { type: "integer" },
          },
        },
        Task: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            projectId: { type: "string", format: "uuid" },
            organizationId: { type: "string", format: "uuid" },
            title: { type: "string" },
            description: { type: "string", nullable: true },
            reporterId: { type: "string", format: "uuid" },
            status: { type: "string", enum: ["todo", "in_progress", "review", "done"] },
            priority: { type: "string", enum: ["low", "medium", "high", "urgent"] },
            dueDate: { type: "string", format: "date-time", nullable: true },
            createdAt: { type: "string", format: "date-time" },
            updatedAt: { type: "string", format: "date-time" },
            deletedAt: { type: "string", format: "date-time", nullable: true },
          },
        },
        TaskList: {
          type: "object",
          properties: {
            data: { type: "array", items: { $ref: "#/components/schemas/Task" } },
            total: { type: "integer" },
            page: { type: "integer" },
            limit: { type: "integer" },
          },
        },
        TaskAssignResult: {
          allOf: [
            { $ref: "#/components/schemas/Task" },
            {
              type: "object",
              properties: {
                notificationJobId: {
                  type: "string",
                  format: "uuid",
                  nullable: true,
                  description: "EmailJob id — poll GET /jobs/{id} with this to see notification status.",
                },
              },
            },
          ],
        },
        EmailJob: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            status: { type: "string", enum: ["pending", "active", "completed", "failed"] },
            type: { type: "string", example: "task_assigned" },
            taskId: { type: "string", format: "uuid" },
            userId: { type: "string", format: "uuid" },
            recipient: { type: "string", format: "email" },
            attempts: { type: "integer" },
            createdAt: { type: "string", format: "date-time" },
            startedAt: { type: "string", format: "date-time", nullable: true },
            completedAt: { type: "string", format: "date-time", nullable: true },
            error: { type: "string", nullable: true },
          },
        },
      },
      responses: {
        Unauthorized: {
          description: "Missing, invalid, or expired access token",
          content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
        },
        Forbidden: {
          description: "Authenticated but not permitted to perform this action",
          content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
        },
        NotFound: {
          description: "Resource not found",
          content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
        },
        Conflict: {
          description: "Conflicting state (e.g. duplicate, already exists)",
          content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
        },
        ValidationError: {
          description: "Request body/query failed validation",
          content: { "application/json": { schema: { $ref: "#/components/schemas/ValidationErrorResponse" } } },
        },
      },
    },
  },
  apis: [routesGlob],
};

const openapiSpec = swaggerJsdoc(options);

export default openapiSpec;
