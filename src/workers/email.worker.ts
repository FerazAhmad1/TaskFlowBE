import "dotenv/config";
import { Worker } from "bullmq";
import type { Job } from "bullmq";
import bullmqConnection from "../config/bullmq-connection.js";
import { QUEUE_NAMES, EMAIL_RATE_LIMIT, OUTBOX_DISPATCH_INTERVAL_MS } from "../config/queue.js";
import { emailDlqQueue } from "../queues/email.queue.js";
import type { EmailJobPayload } from "../services/outbox.service.js";
import outboxService from "../services/outbox.service.js";
import EmailJobRepository from "../repositories/email-job.repository.js";
import Database from "../database/index.js";
import RedisClient from "../database/redis.js";
import logger from "../utils/logger.js";

const emailJobRepository = new EmailJobRepository();

/**
 * Mock email sender. Never talks to a real provider. Failure can be forced
 * deterministically via MOCK_EMAIL_FAILURE_RATE (0..1, default 0) to exercise
 * the retry/backoff/DLQ path locally or in tests, e.g.:
 *   MOCK_EMAIL_FAILURE_RATE=1 npm run dev:worker
 */
async function sendMockEmail(data: EmailJobPayload): Promise<void> {
  console.log(
    ["Sending task assignment email", "", `To: ${data.recipient}`, `Subject: ${data.subject}`, `Task ID: ${data.taskId}`].join(
      "\n",
    ),
  );

  const failureRate = Number(process.env.MOCK_EMAIL_FAILURE_RATE ?? 0);
  if (failureRate > 0 && Math.random() < failureRate) {
    throw new Error("Mock email provider rejected the message");
  }
}

async function processor(job: Job<EmailJobPayload>): Promise<void> {
  const { emailJobId } = job.data;

  const row = await emailJobRepository.findById(emailJobId);
  if (!row) {
    // Defensive: the parent Task (and its cascaded EmailJob rows) may have
    // been deleted between publish and processing. Nothing to do.
    logger.warn("EmailJob row not found, skipping", { emailJobId });
    return;
  }

  await emailJobRepository.markActive(emailJobId);
  logger.info("Processing email job", { emailJobId, attempt: job.attemptsMade + 1, bullJobId: job.id });

  await sendMockEmail(job.data);

  await emailJobRepository.markCompleted(emailJobId);
  logger.info("Email job completed", { emailJobId });
}

const worker = new Worker<EmailJobPayload>(QUEUE_NAMES.email, processor, {
  connection: bullmqConnection,
  concurrency: Number(process.env.EMAIL_WORKER_CONCURRENCY ?? 5),
  // Global rate limit, enforced by BullMQ via Redis — shared across every
  // Worker instance/process consuming this queue, not an in-memory counter.
  limiter: EMAIL_RATE_LIMIT,
});

worker.on("completed", (job) => {
  logger.info("BullMQ job completed", { bullJobId: job.id, emailJobId: job.data.emailJobId });
});

// Fires after EVERY failed attempt. Only once attemptsMade reaches the
// configured attempts (i.e. retries are truly exhausted) do we escalate to
// the DLQ and mark the application-level status as `failed`. An
// intermediate retry leaves status as `active` with the latest error
// recorded, since the job may still succeed on a later attempt.
worker.on("failed", async (job, error) => {
  if (!job) return;
  const { emailJobId } = job.data;
  const maxAttempts = job.opts.attempts ?? 1;

  if (job.attemptsMade >= maxAttempts) {
    logger.error("Email job exhausted all retries, moving to DLQ", {
      emailJobId,
      attempts: job.attemptsMade,
      error: error.message,
    });
    try {
      await emailDlqQueue.add(job.name, job.data, job.id ? { jobId: job.id } : {});
    } catch (dlqError) {
      logger.error("Failed to push exhausted job to DLQ", {
        emailJobId,
        error: dlqError instanceof Error ? dlqError.message : String(dlqError),
      });
    }
    await emailJobRepository.markFailed(emailJobId, error.message);
  } else {
    logger.warn("Email job attempt failed, will retry", {
      emailJobId,
      attempt: job.attemptsMade,
      error: error.message,
    });
    await emailJobRepository.recordAttemptError(emailJobId, error.message);
  }
});

worker.on("error", (error) => {
  logger.error("Email worker error", { error: error.message });
});

const database = Database.getInstance();
const redisClient = RedisClient.getInstance();

database
  .connect()
  .then(() => {
    logger.info("Worker connected to database");
    // Runs alongside the API process's own poller (see server.ts) for
    // redundancy: as long as either process is alive, unpublished outbox
    // rows keep getting swept. Safe to run from both — publishing is
    // idempotent via the deterministic BullMQ jobId.
    outboxService.start(OUTBOX_DISPATCH_INTERVAL_MS);
    logger.info("Email worker listening", { queue: QUEUE_NAMES.email, rateLimit: EMAIL_RATE_LIMIT });
  })
  .catch((error) => {
    logger.error("Worker failed to connect to database", { error: error.message });
    process.exit(1);
  });

const shutdown = async () => {
  logger.info("Worker shutting down...");
  outboxService.stop();
  // Worker.close() stops accepting new jobs and waits for any in-flight
  // job to finish before resolving.
  await worker.close();
  await database.disconnect();
  await redisClient.disconnect();
  await bullmqConnection.quit();
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
