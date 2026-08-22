import TaskRepository from "../repositories/task.repository.js";
import TaskAssignmentRepository from "../repositories/task-assignment.repository.js";
import OrgMemberRepository from "../repositories/org-member.repository.js";
import AppError from "../errors/app-error.js";
import type { Project, Task } from "../generated/prisma/client.js";
import { STATUS_VALUES } from "../schemas/task.schema.js";
import type { CreateTaskInput, ListTasksQuery, UpdateTaskInput } from "../schemas/task.schema.js";

type RequestUser = { id: string; organizationId?: string };
const ADMIN_ONLY_FIELDS = ["title", "description", "priority", "reporterId"] as const;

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

  public async update(user: RequestUser, task: Task, input: UpdateTaskInput) {
    const organizationId = this.requireActiveOrg(user);
    const touchesAdminOnlyField = ADMIN_ONLY_FIELDS.some((field) => input[field] !== undefined);
    await this.assertCanEdit(user.id, task, organizationId, touchesAdminOnlyField);

    if (input.status !== undefined) {
      this.assertValidStatusTransition(task.status, input.status);
    }

    if (input.assigneeId) {
      const isMember = await this.orgMemberRepository.isMember(input.assigneeId, organizationId);
      if (!isMember) {
        throw new AppError(400, "The user being assigned is not a member of this organization");
      }
      await this.taskAssignmentRepository.addAssignee(task.id, organizationId, input.assigneeId);
    }

    if (input.reporterId) {
      const isMember = await this.orgMemberRepository.isMember(input.reporterId, organizationId);
      if (!isMember) {
        throw new AppError(400, "The new reporter is not a member of this organization");
      }
    }

    return this.taskRepository.update(task.id, organizationId, {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.priority !== undefined ? { priority: input.priority } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
      ...(input.reporterId !== undefined ? { reporterId: input.reporterId } : {}),
    });
  }

  public async remove(user: RequestUser, task: Task): Promise<void> {
    const organizationId = this.requireActiveOrg(user);
    const role = await this.orgMemberRepository.findRole(user.id, organizationId);
    const isReporter = task.reporterId === user.id;
    if (role !== "org_admin" && !isReporter) {
      throw new AppError(403, "Only the task's reporter or an organization admin can delete this task");
    }
    await this.taskRepository.softDelete(task.id, organizationId);
  }

  private async assertCanEdit(
    userId: string,
    task: Task,
    organizationId: string,
    touchesAdminOnlyField: boolean,
  ): Promise<void> {
    const role = await this.orgMemberRepository.findRole(userId, organizationId);
    const isReporter = task.reporterId === userId;
    if (role === "org_admin" || isReporter) return;

    if (touchesAdminOnlyField) {
      throw new AppError(403, "Only the task's reporter or an organization admin can edit this field");
    }

    const isAssignee = await this.taskAssignmentRepository.isAssignee(task.id, userId);
    if (!isAssignee) {
      throw new AppError(403, "Only the task's reporter, an organization admin, or an assignee can edit this task");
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
