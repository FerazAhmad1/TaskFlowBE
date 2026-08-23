import express from "express";
import AuthRouter from "./routes/auth";
import ProjectRouter from "./routes/project.routes.js";
import TaskRouter from "./routes/task.routes.js";
import JobRouter from "./routes/job.routes.js";
import errorHandler from "./middlewares/error-handler.js";
const app = express();

app.use(express.json());
app.use("/api/v1/auth", AuthRouter);
app.use("/api/v1/projects", ProjectRouter);
app.use("/api/v1/tasks", TaskRouter);
app.use("/api/v1/jobs", JobRouter);
app.use(errorHandler);
export default app;
