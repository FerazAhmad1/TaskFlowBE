import { db } from "../database/index.js";
import type { EmailJob, Prisma } from "../generated/prisma/client.js";

type Client = Prisma.TransactionClient | typeof db;

export interface CreateEmailJobInput {
  taskId: string;
  organizationId: string;
  assigneeId: string;
  recipient: string;
  subject: string;
  payload?: Prisma.InputJsonValue;
}

class EmailJobRepository {
  public create(input: CreateEmailJobInput, client: Client = db): Promise<EmailJob> {
    return client.emailJob.create({ data: input });
  }

  public findById(id: string): Promise<EmailJob | null> {
    return db.emailJob.findUnique({ where: { id } });
  }

  public findUnpublished(limit = 50): Promise<EmailJob[]> {
    return db.emailJob.findMany({
      where: { publishedAt: null },
      orderBy: { createdAt: "asc" },
      take: limit,
    });
  }

  // Conditional update: only succeeds if nobody else has published this row
  // yet. Returns whether THIS call was the one that marked it published, so
  // callers can tell whether they won or lost a race with another publisher.
  public async markPublished(id: string): Promise<boolean> {
    const result = await db.emailJob.updateMany({
      where: { id, publishedAt: null },
      data: { publishedAt: new Date() },
    });
    return result.count > 0;
  }

  public markActive(id: string): Promise<EmailJob> {
    return db.emailJob.update({
      where: { id },
      data: { status: "active", startedAt: new Date(), attempts: { increment: 1 } },
    });
  }

  public markCompleted(id: string): Promise<EmailJob> {
    return db.emailJob.update({
      where: { id },
      data: { status: "completed", completedAt: new Date(), error: null },
    });
  }

  // Records the latest failure message without changing status — used
  // between retries, while BullMQ still has attempts remaining.
  public recordAttemptError(id: string, error: string): Promise<EmailJob> {
    return db.emailJob.update({ where: { id }, data: { error } });
  }

  public markFailed(id: string, error: string): Promise<EmailJob> {
    return db.emailJob.update({
      where: { id },
      data: { status: "failed", error, failedAt: new Date() },
    });
  }
}

export default EmailJobRepository;
