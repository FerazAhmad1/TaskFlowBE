import { Queue } from "bullmq";
import bullmqConnection from "../config/bullmq-connection.js";
import { QUEUE_NAMES, EMAIL_JOB_RETRY } from "../config/queue.js";

// Primary queue: BullMQ handles retry scheduling/backoff for each job here.
export const emailQueue = new Queue(QUEUE_NAMES.email, {
  connection: bullmqConnection,
  defaultJobOptions: {
    attempts: EMAIL_JOB_RETRY.attempts,
    backoff: EMAIL_JOB_RETRY.backoff,
    removeOnComplete: { count: 1000 },
    removeOnFail: true,
  },
});

// Dead-letter queue: no Worker consumes this. Jobs that exhaust all retries
// on the primary queue are copied here (by email.worker.ts) so they remain
// durably inspectable instead of being silently discarded.
export const emailDlqQueue = new Queue(QUEUE_NAMES.emailDlq, {
  connection: bullmqConnection,
  defaultJobOptions: {
    removeOnComplete: false,
    removeOnFail: false,
  },
});
