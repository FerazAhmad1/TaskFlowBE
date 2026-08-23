import { emailQueue } from "../queues/email.queue.js";
import EmailJobRepository from "../repositories/email-job.repository.js";
import logger from "../utils/logger.js";
import { OUTBOX_DISPATCH_INTERVAL_MS } from "../config/queue.js";
import type { EmailJob } from "../generated/prisma/client.js";

export interface EmailJobPayload {
  emailJobId: string;
  taskId: string;
  assigneeId: string;
  recipient: string;
  subject: string;
  payload: unknown;
}

/**
 * Outbox Dispatcher — the bridge between the durable Postgres outbox
 * (EmailJob rows) and BullMQ. A row becoming `publishedAt: null` is the only
 * durable signal of "notification intent not yet in Redis"; this service is
 * the sole thing responsible for closing that gap, and it does so twice:
 *  - opportunistically, right after a transaction commits (best-effort, for
 *    low latency in the common case)
 *  - via a periodic sweep (`publishPending`), so a crashed dispatcher, a
 *    Redis outage at commit time, or a missed opportunistic call can never
 *    permanently strand a row.
 *
 * Publishing uses BullMQ's jobId = the EmailJob's own id, which makes
 * `queue.add()` idempotent: adding a job with an id that already exists (and
 * hasn't been removed) is a safe no-op, not a duplicate. That's what makes
 * it safe to call `publish()` for the same row from multiple places/processes
 * concurrently (inline call + poller sweep, API process + worker process).
 */
class OutboxService {
  private timer: NodeJS.Timeout | null = null;
  private sweeping = false;

  constructor(private readonly emailJobRepository: EmailJobRepository = new EmailJobRepository()) {}

  public async publish(job: EmailJob): Promise<void> {
    if (job.publishedAt) return;

    await emailQueue.add(
      job.type,
      {
        emailJobId: job.id,
        taskId: job.taskId,
        assigneeId: job.assigneeId,
        recipient: job.recipient,
        subject: job.subject,
        payload: job.payload,
      } satisfies EmailJobPayload,
      { jobId: job.id },
    );

    await this.emailJobRepository.markPublished(job.id);
  }

  public async publishPending(limit = 50): Promise<number> {
    const jobs = await this.emailJobRepository.findUnpublished(limit);
    let published = 0;
    for (const job of jobs) {
      try {
        await this.publish(job);
        published++;
      } catch (error) {
        logger.error("Failed to publish outbox job to BullMQ, will retry on next sweep", {
          emailJobId: job.id,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return published;
  }

  public start(intervalMs: number = OUTBOX_DISPATCH_INTERVAL_MS): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      if (this.sweeping) return;
      this.sweeping = true;
      this.publishPending()
        .catch((error) =>
          logger.error("Outbox dispatcher sweep failed", {
            error: error instanceof Error ? error.message : String(error),
          }),
        )
        .finally(() => {
          this.sweeping = false;
        });
    }, intervalMs);
    this.timer.unref();
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

const outboxService = new OutboxService();
export default outboxService;
export { OutboxService };
