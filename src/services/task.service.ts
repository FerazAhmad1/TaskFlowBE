import TaskRepository from "../repositories/task.repository.js";
import TaskAssignmentRepository from "../repositories/task-assignment.repository.js";
import OrgMemberRepository from "../repositories/org-member.repository.js";
import UserRepository from "../repositories/user.repository.js";
import EmailJobRepository from "../repositories/email-job.repository.js";
import AppError from "../errors/app-error.js";
import { db } from "../database/index.js";
import { redis } from "../database/redis.js";
import { Prisma } from "../generated/prisma/client.js";
import type { Project, Task } from "../generated/prisma/client.js";
import { STATUS_VALUES } from "../schemas/task.schema.js";
import outboxService from "./outbox.service.js";
import logger from "../utils/logger.js";
import { ASSIGNMENT_DEDUP_TTL_SECONDS } from "../config/queue.js";
import type {
  CreateTaskInput,
  ListTasksQuery,
  UpdateTaskDetailsInput,
  UpdateTaskStatusInput,
} from "../schemas/task.schema.js";

type RequestUser = { id: string; organizationId?: string };

class TaskService {
  constructor(
    private readonly taskRepository: TaskRepository = new TaskRepository(),
    private readonly taskAssignmentRepository: TaskAssignmentRepository = new TaskAssignmentRepository(),
    private readonly orgMemberRepository: OrgMemberRepository = new OrgMemberRepository(),
    private readonly userRepository: UserRepository = new UserRepository(),
    private readonly emailJobRepository: EmailJobRepository = new EmailJobRepository(),
  ) {}

  public async list(user: RequestUser, query: ListTasksQuery) {
    const organizationId = this.requireActiveOrg(user);
    const [data, total] = await this.taskRepository.findMany({ ...query, organizationId });
    return { data, total, page: query.page, limit: query.limit };
  }

  public async create(user: RequestUser, project: Project, input: CreateTaskInput) {
    return this.taskRepository.create({
      projectId: project.id,
      organizationId: project.organizationId,
      reporterId: user.id,
      title: input.title,
      ...(input.description ? { description: input.description } : {}),
      ...(input.priority ? { priority: input.priority } : {}),
      ...(input.dueDate ? { dueDate: input.dueDate } : {}),
    });
  }

  public async updateDetails(user: RequestUser, task: Task, input: UpdateTaskDetailsInput) {
    const organizationId = this.requireActiveOrg(user);
    await this.assertReporterOrAdmin(user.id, task, organizationId);
    return this.taskRepository.update(task.id, organizationId, {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.priority !== undefined ? { priority: input.priority } : {}),
    });
  }

  public async updateStatus(user: RequestUser, task: Task, input: UpdateTaskStatusInput) {
    const organizationId = this.requireActiveOrg(user);
    await this.assertReporterOrAdminOrAssignee(user.id, task, organizationId);
    if (input.status !== undefined) {
      this.assertValidStatusTransition(task.status, input.status);
    }
    return this.taskRepository.update(task.id, organizationId, {
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
    });
  }

  public async assign(user: RequestUser, task: Task, assigneeId: string) {
    const organizationId = this.requireActiveOrg(user);
    await this.assertReporterOrAdminOrAssignee(user.id, task, organizationId);

    const isMember = await this.orgMemberRepository.isMember(assigneeId, organizationId);
    if (!isMember) {
      throw new AppError(400, "The user being assigned is not a member of this organization");
    }

    // Deduplicate rapid/repeated assignment requests (double-click, client
    // retry on timeout) within a short window. This is a UX nicety, not the
    // source of correctness — the TaskAssignment unique constraint below is
    // what permanently prevents a real duplicate assignment. So a Redis
    // outage here fails OPEN (proceed without the lock) rather than blocking
    // the whole assign flow on a non-critical dependency.
    const dedupKey = `assignment-lock:${task.id}:${assigneeId}`;
    try {
      const acquired = await redis.set(dedupKey, "1", "EX", ASSIGNMENT_DEDUP_TTL_SECONDS, "NX");
      if (acquired !== "OK") {
        throw new AppError(409, "A duplicate assignment request is already in progress, please retry shortly");
      }
    } catch (error) {
      if (error instanceof AppError) throw error;
      logger.warn("Dedup lock check failed, proceeding without it", {
        taskId: task.id,
        assigneeId,
        error: error instanceof Error ? error.message : String(error),
      });
    }

    const assignee = await this.userRepository.findById(assigneeId);
    if (!assignee) {
      throw new AppError(400, "The user being assigned no longer exists");
    }

    // Transactional Outbox: the TaskAssignment row and the EmailJob
    // (notification intent) row are written atomically. If this transaction
    // commits, the notification is durably persisted regardless of whether
    // Redis/BullMQ is reachable at this exact moment — see outbox.service.ts
    // and docs/background-jobs.md for the full consistency rationale.
    let emailJob;
    try {
      emailJob = await db.$transaction(async (tx) => {
        await this.taskAssignmentRepository.addAssignee(task.id, organizationId, assigneeId, tx);
        return this.emailJobRepository.create(
          {
            taskId: task.id,
            organizationId,
            assigneeId,
            recipient: assignee.email,
            subject: `You have been assigned to "${task.title}"`,
            payload: { taskId: task.id, taskTitle: task.title, assignedByUserId: user.id },
          },
          tx,
        );
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new AppError(409, "This user is already assigned to this task");
      }
      throw error;
    }

    // Best-effort immediate publish to BullMQ. Deliberately not awaited by
    // the response — the API must not wait on BullMQ/email processing. Any
    // failure here (e.g. Redis down) is non-fatal: the Outbox Dispatcher's
    // periodic sweep will pick up this row later since publishedAt is still
    // null (see outbox.service.ts).
    void outboxService.publish(emailJob).catch((error) => {
      logger.warn("Immediate outbox publish failed; will be retried by the dispatcher sweep", {
        emailJobId: emailJob.id,
        error: error instanceof Error ? error.message : String(error),
      });
    });

    return { ...task, notificationJobId: emailJob.id };
  }

  public async reassignReporter(user: RequestUser, task: Task, reporterId: string) {
    const organizationId = this.requireActiveOrg(user);
    await this.assertReporterOrAdmin(user.id, task, organizationId);
    const isMember = await this.orgMemberRepository.isMember(reporterId, organizationId);
    if (!isMember) {
      throw new AppError(400, "The new reporter is not a member of this organization");
    }
    return this.taskRepository.update(task.id, organizationId, { reporterId });
  }

  public async remove(user: RequestUser, task: Task): Promise<void> {
    const organizationId = this.requireActiveOrg(user);
    await this.assertReporterOrAdmin(user.id, task, organizationId);
    await this.taskRepository.softDelete(task.id, organizationId);
  }

  private async assertReporterOrAdmin(userId: string, task: Task, organizationId: string): Promise<void> {
    const role = await this.orgMemberRepository.findRole(userId, organizationId);
    const isReporter = task.reporterId === userId;
    if (role !== "org_admin" && !isReporter) {
      throw new AppError(403, "Only the task's reporter or an organization admin can perform this action");
    }
  }

  private async assertReporterOrAdminOrAssignee(userId: string, task: Task, organizationId: string): Promise<void> {
    const role = await this.orgMemberRepository.findRole(userId, organizationId);
    const isReporter = task.reporterId === userId;
    if (role === "org_admin" || isReporter) return;

    const isAssignee = await this.taskAssignmentRepository.isAssignee(task.id, userId);
    if (!isAssignee) {
      throw new AppError(
        403,
        "Only the task's reporter, an organization admin, or an assignee can perform this action",
      );
    }
  }

  private assertValidStatusTransition(currentStatus: string, nextStatus: string): void {
    const currentIndex = STATUS_VALUES.indexOf(currentStatus as (typeof STATUS_VALUES)[number]);
    const nextIndex = STATUS_VALUES.indexOf(nextStatus as (typeof STATUS_VALUES)[number]);
    if (Math.abs(nextIndex - currentIndex) > 1) {
      throw new AppError(
        400,
        `Invalid status transition from "${currentStatus}" to "${nextStatus}" — status can only move one step at a time through ${STATUS_VALUES.join(" -> ")}`,
      );
    }
  }

  private requireActiveOrg(user: RequestUser): string {
    if (!user.organizationId) {
      throw new AppError(403, "No active organization on this session. Please log in again.");
    }
    return user.organizationId;
  }
}

export default TaskService;
