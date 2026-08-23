import TaskRepository from "../repositories/task.repository.js";
import TaskAssignmentRepository from "../repositories/task-assignment.repository.js";
import OrgMemberRepository from "../repositories/org-member.repository.js";
import AppError from "../errors/app-error.js";
import type { Project, Task } from "../generated/prisma/client.js";
import { STATUS_VALUES } from "../schemas/task.schema.js";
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
    await this.taskAssignmentRepository.addAssignee(task.id, organizationId, assigneeId);
    return task;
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
