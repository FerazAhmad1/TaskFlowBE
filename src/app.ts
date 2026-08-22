import express from "express";
import AuthRouter from "./routes/auth";
import errorHandler from "./middlewares/error-handler.js";
const app = express();

app.use(express.json());
app.use("/api/v1/auth", AuthRouter);
app.use(errorHandler);
export default app;
