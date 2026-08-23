import EmailJobRepository from "../repositories/email-job.repository.js";
import AppError from "../errors/app-error.js";

type RequestUser = { organizationId?: string };

class EmailJobService {
  constructor(private readonly emailJobRepository: EmailJobRepository = new EmailJobRepository()) {}

  public async getById(user: RequestUser, id: string) {
    if (!user.organizationId) {
      throw new AppError(403, "No active organization on this session. Please log in again.");
    }

    const job = await this.emailJobRepository.findById(id);
    if (!job) {
      throw new AppError(404, "Job not found");
    }
    if (job.organizationId !== user.organizationId) {
      throw new AppError(
        403,
        "Job does not belong to your current active organization. Please switch the organization first.",
      );
    }

    return {
      id: job.id,
      status: job.status,
      type: job.type,
      taskId: job.taskId,
      userId: job.assigneeId,
      recipient: job.recipient,
      attempts: job.attempts,
      createdAt: job.createdAt,
      startedAt: job.startedAt,
      completedAt: job.completedAt,
      error: job.error,
    };
  }
}

export default EmailJobService;
