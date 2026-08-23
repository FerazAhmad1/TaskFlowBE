import express from "express";
import authenticate from "../middlewares/authenticate.js";
import { getJob } from "../controllers/job.controller.js";

const router = express.Router();
router.use(authenticate);

/**
 * @openapi
 * /jobs/{id}:
 *   get:
 *     summary: Get the status of a background notification job (e.g. an assignment email)
 *     tags: [Jobs]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *         description: The EmailJob id, returned as notificationJobId from PATCH /tasks/{id}/assign.
 *     responses:
 *       200:
 *         description: Job status and metadata
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/EmailJob' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
router.get("/:id", getJob);

export default router;
