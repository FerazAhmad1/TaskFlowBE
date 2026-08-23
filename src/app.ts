import express from "express";
import swaggerUi from "swagger-ui-express";
import AuthRouter from "./routes/auth";
import ProjectRouter from "./routes/project.routes.js";
import TaskRouter from "./routes/task.routes.js";
import JobRouter from "./routes/job.routes.js";
import errorHandler from "./middlewares/error-handler.js";
import openapiSpec from "./config/swagger.js";
const app = express();

app.use(express.json());
app.use("/api/v1/auth", AuthRouter);
app.use("/api/v1/projects", ProjectRouter);
app.use("/api/v1/tasks", TaskRouter);
app.use("/api/v1/jobs", JobRouter);
app.get("/api-docs.json", (_req, res) => res.json(openapiSpec));
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(openapiSpec));
app.use(errorHandler);
export default app;
