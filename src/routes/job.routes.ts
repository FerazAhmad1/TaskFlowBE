import express from "express";
import authenticate from "../middlewares/authenticate.js";
import { getJob } from "../controllers/job.controller.js";

const router = express.Router();
router.use(authenticate);

router.get("/:id", getJob);

export default router;
